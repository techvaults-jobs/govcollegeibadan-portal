"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import * as bcrypt from "bcryptjs"
import type { ClassLevel, Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { assertCapability, ActionError, getCurrentUser } from "@/lib/session"
import { can, isStaffRole } from "@/lib/roles"
import { runAction, ok, fail, text } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"
import { writeAudit } from "@/lib/audit"
import { hash, nextAdmissionNo, tempPassword } from "@/lib/accounts"

const email = z
  .string()
  .email("Enter a valid email")
  .transform((s) => s.toLowerCase())

// ─── Students ──────────────────────────────────────────────────────────────

const studentSchema = z.object({
  firstName: z.string().min(1, "First name is required").max(60),
  lastName: z.string().min(1, "Surname is required").max(60),
  otherNames: z.string().max(80).optional(),
  gender: z.enum(["MALE", "FEMALE"]),
  classArmId: z.string().min(1, "Choose a class"),
  houseId: z.string().optional(),
})

/**
 * Admits a student: the record, a student login (admission number + temporary
 * password), and the parent, either an existing one or a new parent login.
 * The temporary passwords are shown once, here, and must be changed at first sign-in.
 */
export async function createStudent(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("students.manage")
    const data = studentSchema.parse({
      firstName: text(form, "firstName"),
      lastName: text(form, "lastName"),
      otherNames: text(form, "otherNames"),
      gender: form.get("gender") ?? "MALE",
      classArmId: text(form, "classArmId"),
      houseId: text(form, "houseId"),
    })
    const admissionNo = (text(form, "admissionNo") ?? (await nextAdmissionNo())).toUpperCase()
    const dob = text(form, "dateOfBirth")
    const existingParentEmail = text(form, "parentEmail")?.toLowerCase()
    const newParentName = text(form, "parentName")

    const studentPassword = tempPassword()
    let parentPassword: string | null = null
    let parentId: string | null = null

    if (existingParentEmail) {
      const parentUser = await prisma.user.findUnique({ where: { email: existingParentEmail }, include: { parent: true } })
      if (parentUser?.parent) parentId = parentUser.parent.id
      else if (parentUser) return fail(`${existingParentEmail} belongs to a staff login, not a parent.`)
      else if (!newParentName) return fail("No parent with that email yet. Fill in the parent's name to create their login.")
    }

    const student = await prisma.$transaction(async (tx) => {
      if (!parentId && newParentName && existingParentEmail) {
        parentPassword = tempPassword()
        const parentUser = await tx.user.create({
          data: {
            email: existingParentEmail,
            name: newParentName,
            phone: text(form, "parentPhone"),
            role: "PARENT",
            password: await hash(parentPassword),
            mustChangePassword: true,
            parent: { create: {} },
          },
          include: { parent: true },
        })
        parentId = parentUser.parent!.id
      }
      const login = await tx.user.create({
        data: {
          username: admissionNo.toLowerCase(),
          name: `${data.firstName} ${data.lastName}`,
          role: "STUDENT",
          password: await hash(studentPassword),
          mustChangePassword: true,
        },
      })
      return tx.student.create({
        data: {
          ...data,
          houseId: data.houseId || null,
          admissionNo,
          userId: login.id,
          isBoarder: form.get("isBoarder") === "on",
          dateOfBirth: dob ? new Date(dob) : null,
          stateOfOrigin: text(form, "stateOfOrigin"),
          ...(parentId
            ? { guardians: { create: { parentId, relationship: text(form, "relationship") ?? "Parent", isPrimary: true } } }
            : {}),
        },
      })
    })
    await writeAudit({ userId: user.id, action: "CREATE", entityType: "Student", entityId: student.id, detail: { admissionNo } })
    revalidatePath("/students")
    const lines = [
      `${data.firstName} ${data.lastName} admitted as ${admissionNo}.`,
      `Student login: ${admissionNo.toLowerCase()} / ${studentPassword}`,
    ]
    if (parentPassword) lines.push(`Parent login: ${existingParentEmail} / ${parentPassword}`)
    else if (parentId) lines.push(`Linked to existing parent ${existingParentEmail}.`)
    return ok(lines.join("\n"), { studentId: student.id })
  })
}

export async function updateStudent(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("students.manage")
    const id = String(form.get("id"))
    const data = studentSchema.parse({
      firstName: text(form, "firstName"),
      lastName: text(form, "lastName"),
      otherNames: text(form, "otherNames"),
      gender: form.get("gender") ?? "MALE",
      classArmId: text(form, "classArmId"),
      houseId: text(form, "houseId"),
    })
    const status = z.enum(["ACTIVE", "GRADUATED", "WITHDRAWN", "SUSPENDED"]).parse(form.get("status"))
    const dob = text(form, "dateOfBirth")
    const before = await prisma.student.findUniqueOrThrow({ where: { id }, include: { classArm: true } })
    const leaving = (status === "GRADUATED" || status === "WITHDRAWN") && before.status !== status
    const student = await prisma.student.update({
      where: { id },
      data: {
        ...data,
        houseId: data.houseId || null,
        status,
        isBoarder: form.get("isBoarder") === "on",
        dateOfBirth: dob ? new Date(dob) : null,
        stateOfOrigin: text(form, "stateOfOrigin") ?? null,
        bloodGroup: text(form, "bloodGroup") ?? null,
        medicalNotes: text(form, "medicalNotes") ?? null,
        // Record when and from which class a student leaves; coming back clears it.
        ...(leaving ? { leftOn: new Date(), leftClass: before.classArm?.name ?? null } : {}),
        ...(status === "ACTIVE" ? { leftOn: null, leftClass: null } : {}),
      },
    })
    // A student who leaves can no longer sign in.
    if (student.userId)
      await prisma.user.update({
        where: { id: student.userId },
        data: { isActive: status === "ACTIVE" || status === "SUSPENDED", name: `${data.firstName} ${data.lastName}` },
      })
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: "Student", entityId: id, detail: { status } })
    revalidatePath(`/students/${id}`)
    return ok("Student record saved.")
  })
}

export async function linkParent(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("parents.manage")
    const studentId = String(form.get("studentId"))
    const parentEmail = email.parse(text(form, "parentEmail") ?? "")
    const parentUser = await prisma.user.findUnique({ where: { email: parentEmail }, include: { parent: true } })
    if (!parentUser?.parent) return fail("No parent login with that email. Create the parent under Parents first.")
    await prisma.studentGuardian.upsert({
      where: { studentId_parentId: { studentId, parentId: parentUser.parent.id } },
      create: { studentId, parentId: parentUser.parent.id, relationship: text(form, "relationship") ?? "Parent" },
      update: { relationship: text(form, "relationship") ?? "Parent" },
    })
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: "StudentGuardian", entityId: studentId, detail: { parentEmail } })
    revalidatePath(`/students/${studentId}`)
    return ok(`${parentUser.name} can now see this student.`)
  })
}

export async function unlinkParent(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("parents.manage")
    const id = String(form.get("id"))
    const link = await prisma.studentGuardian.delete({ where: { id } })
    await writeAudit({ userId: user.id, action: "DELETE", entityType: "StudentGuardian", entityId: link.studentId })
    revalidatePath(`/students/${link.studentId}`)
    return ok("Parent unlinked.")
  })
}

// ─── Parents and staff ─────────────────────────────────────────────────────

export async function createParent(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("parents.manage")
    const name = z.string().min(3, "Enter the parent's full name").parse(text(form, "name"))
    const address = email.parse(text(form, "email") ?? "")
    const password = tempPassword()
    await prisma.user.create({
      data: {
        email: address,
        name,
        phone: text(form, "phone"),
        role: "PARENT",
        password: await hash(password),
        mustChangePassword: true,
        parent: { create: { occupation: text(form, "occupation"), address: text(form, "address") } },
      },
    })
    await writeAudit({ userId: user.id, action: "CREATE", entityType: "Parent", entityId: address })
    revalidatePath("/parents")
    return ok(`Parent login created.\n${address} / ${password}\nLink their children from each student's page.`)
  })
}

const STAFF_ROLES = [
  "PRINCIPAL",
  "BURSAR",
  "TEACHER",
  "HOUSE_MASTER",
  "NURSE",
  "SECURITY",
  "LIBRARIAN",
  "STORE_KEEPER",
  "BUTTERY_OPERATOR",
  "SUPER_ADMIN",
] as const

export async function createStaff(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("staff.manage")
    const role = z.enum(STAFF_ROLES).parse(form.get("role"))
    if (role === "SUPER_ADMIN" && user.role !== "SUPER_ADMIN") throw new ActionError("Only a system administrator can create another.")
    const name = z.string().min(3, "Enter the full name").parse(text(form, "name"))
    const address = email.parse(text(form, "email") ?? "")
    const count = await prisma.staff.count()
    const password = tempPassword()
    await prisma.user.create({
      data: {
        email: address,
        name,
        phone: text(form, "phone"),
        role,
        password: await hash(password),
        mustChangePassword: true,
        staff: {
          create: {
            staffNo: text(form, "staffNo") ?? `GCI/STF/${String(count + 1).padStart(3, "0")}`,
            title: text(form, "title"),
            designation: text(form, "designation"),
          },
        },
      },
    })
    await writeAudit({ userId: user.id, action: "CREATE", entityType: "Staff", entityId: address, detail: { role } })
    revalidatePath("/staff")
    return ok(`Login created.\n${address} / ${password}`)
  })
}

/** Gives someone a fresh temporary password and signs them out everywhere. */
export async function resetLogin(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const actor = await getCurrentUser()
    if (!actor) throw new ActionError("Please sign in again.")
    const target = await prisma.user.findUniqueOrThrow({ where: { id: String(form.get("userId")) } })
    const allowed =
      (isStaffRole(target.role) && can(actor.role, "staff.manage")) ||
      (target.role === "PARENT" && can(actor.role, "parents.manage")) ||
      (target.role === "STUDENT" && can(actor.role, "students.manage"))
    if (!allowed || (target.role === "SUPER_ADMIN" && actor.role !== "SUPER_ADMIN")) throw new ActionError("You cannot reset this login.")
    const password = tempPassword()
    await prisma.user.update({
      where: { id: target.id },
      data: { password: await hash(password), mustChangePassword: true, sessionsValidAfter: new Date() },
    })
    await writeAudit({
      userId: actor.id,
      action: "UPDATE",
      entityType: "User",
      entityId: target.email ?? target.username,
      detail: "password reset",
    })
    return ok(`New temporary password for ${target.email ?? target.username}:\n${password}`)
  })
}

export async function setUserActive(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const actor = await assertCapability("staff.manage")
    const id = String(form.get("userId"))
    if (id === actor.id) return fail("You cannot deactivate yourself.")
    const active = form.get("active") === "1"
    const target = await prisma.user.update({
      where: { id },
      data: { isActive: active, ...(active ? {} : { sessionsValidAfter: new Date() }) },
    })
    await writeAudit({ userId: actor.id, action: "UPDATE", entityType: "User", entityId: target.email, detail: { active } })
    revalidatePath("/staff")
    revalidatePath("/parents")
    return ok(active ? `${target.name} can sign in again.` : `${target.name} can no longer sign in.`)
  })
}

// ─── Classes and subjects ──────────────────────────────────────────────────

export async function createClassArm(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await assertCapability("classes.manage")
    const level = z.enum(["JSS1", "JSS2", "JSS3", "SSS1", "SSS2", "SSS3"]).parse(form.get("level")) as ClassLevel
    const arm = z
      .string()
      .regex(/^[A-Z]{1,2}$/, "The arm is a letter, e.g. E")
      .parse(String(form.get("arm") ?? "").toUpperCase())
    const unit = z.enum(["JSS_I", "JSS_II", "SSS"]).parse(form.get("unit"))
    const name = `${level.slice(0, 3)} ${level.slice(3)}${arm}`
    const created = await prisma.classArm.create({ data: { name, level, arm, unit } })
    const subjects = await prisma.subject.findMany({ where: level.startsWith("SSS") ? { forSenior: true } : { forJunior: true } })
    await prisma.classSubject.createMany({ data: subjects.map((s) => ({ classArmId: created.id, subjectId: s.id })), skipDuplicates: true })
    revalidatePath("/classes")
    return ok(`${name} created with ${subjects.length} subjects.`)
  })
}

export async function setFormTeacher(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("classes.manage")
    const classArmId = String(form.get("classArmId"))
    const staffId = text(form, "staffId") ?? null
    await prisma.classArm.update({ where: { id: classArmId }, data: { formTeacherId: staffId } })
    await writeAudit({
      userId: user.id,
      action: "UPDATE",
      entityType: "ClassArm",
      entityId: classArmId,
      detail: { formTeacherId: staffId },
    })
    revalidatePath(`/classes/${classArmId}`)
    return ok("Form teacher saved.")
  })
}

export async function setSubjectTeachers(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("classes.manage")
    const classArmId = String(form.get("classArmId"))
    const offerings = await prisma.classSubject.findMany({ where: { classArmId } })
    await prisma.$transaction(
      offerings.map((o) => prisma.classSubject.update({ where: { id: o.id }, data: { teacherId: text(form, `teacher_${o.id}`) ?? null } }))
    )
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: "ClassSubject", entityId: classArmId })
    revalidatePath(`/classes/${classArmId}`)
    return ok("Subject teachers saved.")
  })
}

export async function addSubjectToClass(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await assertCapability("classes.manage")
    const classArmId = String(form.get("classArmId"))
    await prisma.classSubject.create({ data: { classArmId, subjectId: String(form.get("subjectId")) } })
    revalidatePath(`/classes/${classArmId}`)
    return ok("Subject added to the class.")
  })
}

export async function removeSubjectFromClass(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await assertCapability("classes.manage")
    const offering = await prisma.classSubject.findUniqueOrThrow({ where: { id: String(form.get("id")) } })
    const scored = await prisma.score.count({ where: { subjectId: offering.subjectId, student: { classArmId: offering.classArmId } } })
    if (scored > 0) return fail("Scores already exist for this subject in this class, so it cannot be removed.")
    await prisma.classSubject.delete({ where: { id: offering.id } })
    revalidatePath(`/classes/${offering.classArmId}`)
    return ok("Subject removed from the class.")
  })
}

const NEXT_LEVEL: Record<ClassLevel, ClassLevel | null> = {
  JSS1: "JSS2",
  JSS2: "JSS3",
  JSS3: "SSS1",
  SSS1: "SSS2",
  SSS2: "SSS3",
  SSS3: null,
}

/**
 * End of session: moves every active student in a class to the class they go
 * up to. SSS 3 students graduate (and their logins close). Students whose
 * third-term report says REPEAT stay in the class.
 */
export async function promoteClass(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("classes.manage")
    const from = await prisma.classArm.findUniqueOrThrow({ where: { id: String(form.get("classArmId")) } })
    const nextLevel = NEXT_LEVEL[from.level]
    const third = await prisma.term.findFirst({ where: { name: "THIRD", session: { isCurrent: true } } })
    const repeaters = third
      ? (
          await prisma.termReport.findMany({
            where: { termId: third.id, promotion: "REPEAT", student: { classArmId: from.id } },
            select: { studentId: true },
          })
        ).map((r) => r.studentId)
      : []
    const where: Prisma.StudentWhereInput = { classArmId: from.id, status: "ACTIVE", id: { notIn: repeaters } }
    const staying = repeaters.length ? ` ${repeaters.length} repeating ${from.name}.` : ""
    if (!nextLevel) {
      const students = await prisma.student.findMany({ where, select: { userId: true } })
      const done = await prisma.student.updateMany({ where, data: { status: "GRADUATED", leftOn: new Date(), leftClass: from.name } })
      await prisma.user.updateMany({
        where: { id: { in: students.map((s) => s.userId).filter((id): id is string => !!id) } },
        data: { isActive: false },
      })
      await writeAudit({ userId: user.id, action: "UPDATE", entityType: "ClassArm", entityId: from.id, detail: { graduated: done.count } })
      revalidatePath("/classes")
      return ok(`${done.count} students of ${from.name} graduated.${staying}`)
    }
    const toId = text(form, "toClassArmId")
    const to = toId
      ? await prisma.classArm.findUnique({ where: { id: toId } })
      : await prisma.classArm.findUnique({ where: { level_arm: { level: nextLevel, arm: from.arm } } })
    if (!to || to.level !== nextLevel) return fail(`Choose a ${nextLevel.slice(0, 3)} ${nextLevel.slice(3)} class to promote into.`)
    const moved = await prisma.student.updateMany({ where, data: { classArmId: to.id } })
    await writeAudit({
      userId: user.id,
      action: "UPDATE",
      entityType: "ClassArm",
      entityId: from.id,
      detail: { promotedTo: to.name, count: moved.count, repeating: repeaters.length },
    })
    revalidatePath("/classes")
    return ok(`${moved.count} students moved from ${from.name} to ${to.name}.${staying}`)
  })
}

export async function createSubject(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await assertCapability("classes.manage")
    const name = z.string().min(2, "Name the subject").max(60).parse(text(form, "name"))
    const code = z
      .string()
      .regex(/^[A-Z]{2,5}$/, "The code is 2 to 5 letters, e.g. MUS")
      .parse(String(form.get("code") ?? "").toUpperCase())
    await prisma.subject.create({
      data: {
        name,
        code,
        forJunior: form.get("forJunior") === "on",
        forSenior: form.get("forSenior") === "on",
        category: text(form, "category"),
      },
    })
    revalidatePath("/subjects")
    return ok(`${name} added. Add it to classes from each class page.`)
  })
}

// ─── Sessions and terms ────────────────────────────────────────────────────

export async function createSession(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("sessions.manage")
    const name = z
      .string()
      .regex(/^\d{4}\/\d{4}$/, "Write the session like 2027/2028")
      .parse(text(form, "name"))
    const [a, b] = name.split("/").map(Number)
    if (b !== a + 1) return fail("The second year must follow the first, e.g. 2027/2028.")
    await prisma.academicSession.create({ data: { name, terms: { create: [{ name: "FIRST" }, { name: "SECOND" }, { name: "THIRD" }] } } })
    await writeAudit({ userId: user.id, action: "CREATE", entityType: "AcademicSession", entityId: name })
    revalidatePath("/sessions")
    return ok(`Session ${name} created with its three terms.`)
  })
}

/** Makes a term the current one. Fees, scores, hostel checks and the header all follow it. */
export async function setCurrentTerm(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("sessions.manage")
    const term = await prisma.term.findUniqueOrThrow({ where: { id: String(form.get("termId")) }, include: { session: true } })
    await prisma.$transaction([
      prisma.term.updateMany({ data: { isCurrent: false } }),
      prisma.academicSession.updateMany({ data: { isCurrent: false } }),
      prisma.term.update({ where: { id: term.id }, data: { isCurrent: true } }),
      prisma.academicSession.update({ where: { id: term.sessionId }, data: { isCurrent: true } }),
    ])
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: "Term", entityId: term.id, detail: "set current" })
    revalidatePath("/", "layout")
    return ok(`${term.name.toLowerCase()} term ${term.session.name} is now the current term.`)
  })
}

export async function updateTerm(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("sessions.manage")
    const date = (k: string) => {
      const v = text(form, k)
      return v ? new Date(v) : null
    }
    const days = text(form, "daysOpened")
    const before = await prisma.term.findUniqueOrThrow({ where: { id: String(form.get("termId")) } })
    const feesDueOn = date("feesDueOn")
    const term = await prisma.term.update({
      where: { id: before.id },
      data: {
        startsOn: date("startsOn"),
        endsOn: date("endsOn"),
        nextTermBegins: date("nextTermBegins"),
        daysOpened: days ? Number(days) : null,
        feesDueOn,
      },
    })
    // Invoices follow the term's due date unless the bursar gave one its own (a payment plan).
    let moved = 0
    if (before.feesDueOn?.getTime() !== feesDueOn?.getTime()) {
      const result = await prisma.invoice.updateMany({
        where: { termId: term.id, dueNote: null, OR: [{ dueDate: null }, ...(before.feesDueOn ? [{ dueDate: before.feesDueOn }] : [])] },
        data: { dueDate: feesDueOn },
      })
      moved = result.count
      await writeAudit({
        userId: user.id,
        action: "UPDATE",
        entityType: "Term",
        entityId: term.id,
        detail: { feesDueOn, invoicesUpdated: moved },
      })
    }
    revalidatePath("/sessions")
    return ok(
      moved
        ? `Term dates saved. ${moved} invoices now due ${feesDueOn ? feesDueOn.toISOString().slice(0, 10) : "with no date"}.`
        : "Term dates saved."
    )
  })
}

// ─── Announcements, settings, account ──────────────────────────────────────

export async function createAnnouncement(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("announcements.manage")
    const title = z.string().min(3, "Give it a title").max(120).parse(text(form, "title"))
    const body = z.string().min(3, "Write the announcement").max(4000).parse(text(form, "body"))
    const audience = z.enum(["EVERYONE", "STAFF", "PARENTS", "STUDENTS"]).parse(form.get("audience"))
    await prisma.announcement.create({ data: { title, body, audience, isPinned: form.get("isPinned") === "on", createdById: user.id } })
    revalidatePath("/announcements")
    return ok("Announcement posted.")
  })
}

export async function deleteAnnouncement(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await assertCapability("announcements.manage")
    await prisma.announcement.delete({ where: { id: String(form.get("id")) } })
    revalidatePath("/announcements")
    return ok("Announcement removed.")
  })
}

export async function updateSettings(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("settings.manage")
    const data: Prisma.SchoolSettingUpdateInput = {}
    // The principal sets the mark split; the bursar sets money matters.
    if (can(user.role, "results.publish")) {
      const ca1Max = Number(form.get("ca1Max"))
      const ca2Max = Number(form.get("ca2Max"))
      const examMax = Number(form.get("examMax"))
      if ([ca1Max, ca2Max, examMax].some((n) => !Number.isInteger(n) || n < 0) || ca1Max + ca2Max + examMax !== 100)
        return fail("1st CA, 2nd CA and exam must add up to 100.")
      Object.assign(data, { ca1Max, ca2Max, examMax })
    }
    if (can(user.role, "fees.manage")) {
      Object.assign(data, {
        bankName: text(form, "bankName") ?? null,
        bankAccountName: text(form, "bankAccountName") ?? null,
        bankAccountNumber: text(form, "bankAccountNumber") ?? null,
        passPaystackFee: form.get("passPaystackFee") === "on",
      })
    }
    await prisma.schoolSetting.update({ where: { id: "school" }, data })
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: "SchoolSetting", entityId: "school", detail: data })
    revalidatePath("/settings")
    return ok("Settings saved.")
  })
}

export async function changePassword(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const current = await getCurrentUser()
    if (!current) throw new ActionError("Please sign in again.")
    const user = await prisma.user.findUniqueOrThrow({ where: { id: current.id } })
    const next = String(form.get("newPassword") ?? "")
    if (!(await bcrypt.compare(String(form.get("currentPassword") ?? ""), user.password)))
      return fail("Your current password is not correct.")
    if (next.length < 8 || !/[A-Za-z]/.test(next) || !/\d/.test(next)) return fail("Use at least 8 characters with letters and numbers.")
    if (next !== String(form.get("confirmPassword") ?? "")) return fail("The new passwords do not match.")
    if (await bcrypt.compare(next, user.password)) return fail("Choose a password different from the current one.")
    // Every other session ends; this one signs in again with the new password.
    await prisma.user.update({
      where: { id: user.id },
      data: { password: await hash(next), mustChangePassword: false, sessionsValidAfter: new Date() },
    })
    await writeAudit({
      userId: user.id,
      action: "UPDATE",
      entityType: "User",
      entityId: user.email ?? user.username,
      detail: "password changed",
    })
    return ok("Password changed. Please sign in with your new password.")
  })
}
