"use server"

import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import type { ApplicationStatus } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { assertCapability } from "@/lib/session"
import { runAction, ok, fail, text } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"
import { requestContext, writeAudit } from "@/lib/audit"
import { docNumber } from "@/lib/doc-number"
import { enrolStudent } from "@/lib/enrol"
import { CLASS_LEVELS } from "@/lib/options"
import { lagosToday, schoolDay } from "@/lib/utils"

/** Nigerian numbers as 11 digits starting 0 (080…, 070…, 090…). Not exported: every export here is a public endpoint. */
function normalisePhone(raw: string) {
  const digits = raw.replace(/\D/g, "")
  if (digits.startsWith("234") && digits.length === 13) return `0${digits.slice(3)}`
  return digits
}

const applicationSchema = z.object({
  firstName: z.string().min(2, "Write the child's first name.").max(60),
  lastName: z.string().min(2, "Write the child's surname.").max(60),
  otherNames: z.string().max(60).optional(),
  gender: z.enum(["MALE", "FEMALE"]),
  level: z.enum(CLASS_LEVELS, { message: "Choose the class applied for." }),
  currentSchool: z.string().max(120).optional(),
  parentName: z.string().min(3, "Write the parent or guardian's full name.").max(80),
  parentEmail: z.string().email("That email address does not look right.").max(120).optional(),
  relationship: z.string().max(40).optional(),
  address: z.string().max(300).optional(),
})

/**
 * Public: a family applies for admission. A hidden field catches robots, and
 * one connection or phone number cannot flood the list.
 */
export async function submitApplication(_: ActionState, form: FormData): Promise<ActionState> {
  let number: string | null = null
  const state = await runAction(async () => {
    if (text(form, "website")) return fail("Something went wrong. Please try again.")
    const data = applicationSchema.parse({
      firstName: text(form, "firstName"),
      lastName: text(form, "lastName"),
      otherNames: text(form, "otherNames"),
      gender: form.get("gender"),
      level: form.get("level"),
      currentSchool: text(form, "currentSchool"),
      parentName: text(form, "parentName"),
      parentEmail: text(form, "parentEmail")?.toLowerCase(),
      relationship: text(form, "relationship"),
      address: text(form, "address"),
    })
    const phone = normalisePhone(text(form, "parentPhone") ?? "")
    if (!/^0[789][01]\d{8}$/.test(phone)) return fail("Write a Nigerian mobile number, e.g. 0803 123 4567.")
    const dob = schoolDay(text(form, "dateOfBirth"))
    if (!dob) return fail("Write the child's date of birth.")
    const age = (schoolDay(lagosToday())!.getTime() - dob.getTime()) / (365.25 * 86_400_000)
    if (age < 8 || age > 20) return fail("Please check the date of birth: the child should be between 8 and 20 years old.")
    if (!form.getAll("consent").includes("on")) return fail("Please confirm the details are correct.")

    const { ip } = await requestContext()
    const hourAgo = new Date(Date.now() - 3_600_000)
    const dayAgo = new Date(Date.now() - 86_400_000)
    const [fromIp, fromPhone, duplicate] = await Promise.all([
      ip ? prisma.application.count({ where: { ip, createdAt: { gte: hourAgo } } }) : 0,
      prisma.application.count({ where: { parentPhone: phone, createdAt: { gte: dayAgo } } }),
      prisma.application.findFirst({
        where: {
          parentPhone: phone,
          firstName: { equals: data.firstName, mode: "insensitive" },
          lastName: { equals: data.lastName, mode: "insensitive" },
          status: { notIn: ["WITHDRAWN", "NOT_ADMITTED"] },
        },
      }),
    ])
    if (duplicate)
      return fail(`An application for ${data.firstName} is already in, number ${duplicate.number}. Check its progress on the status page.`)
    if (fromIp >= 5 || fromPhone >= 3)
      return fail("Too many applications from here today. Please try again tomorrow or contact the school.")

    const application = await prisma.application.create({
      data: { ...data, number: docNumber("APP"), parentPhone: phone, dateOfBirth: dob, boarder: form.get("boarder") === "yes", ip },
    })
    await writeAudit({ userId: null, action: "CREATE", entityType: "Application", entityId: application.number })
    number = application.number
    return ok(`Application ${application.number} received.`)
  })
  if (number) redirect(`/apply/submitted?no=${encodeURIComponent(number)}`)
  return state
}

async function update(
  form: FormData,
  data: Parameters<typeof prisma.application.update>[0]["data"],
  from: ApplicationStatus[],
  done: string
) {
  const user = await assertCapability("admissions.manage")
  const id = String(form.get("applicationId"))
  const changed = await prisma.application.updateMany({
    where: { id, status: { in: from } },
    data: { ...data, decidedById: user.id } as never,
  })
  if (changed.count === 0) return fail("This application has moved on since the page was opened. Refresh and try again.")
  const app = await prisma.application.findUniqueOrThrow({ where: { id } })
  await writeAudit({ userId: user.id, action: "UPDATE", entityType: "Application", entityId: app.number, detail: { status: app.status } })
  revalidatePath("/admissions")
  revalidatePath(`/admissions/${id}`)
  return ok(done)
}

/** Invite to the entrance exam, with when and where; the family sees it on the status page. */
export async function shortlistApplication(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const when = text(form, "examAt")
    const examAt = when && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(when) ? new Date(`${when}:00+01:00`) : null
    if (!examAt) return fail("Choose the exam date and time.")
    const venue = text(form, "examVenue")
    if (!venue) return fail("Say where the exam holds.")
    return update(
      form,
      {
        status: "SHORTLISTED",
        examAt,
        examVenue: venue,
        message: text(form, "message") ?? "Please bring a pencil, an eraser and a passport photograph.",
      },
      ["SUBMITTED", "SHORTLISTED", "WAITLISTED"],
      "Invited to the entrance exam."
    )
  })
}

export async function recordExamScore(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const score = Number(text(form, "score"))
    if (!Number.isFinite(score) || score < 0 || score > 100) return fail("Enter the score out of 100.")
    return update(form, { status: "EXAM_TAKEN", score }, ["SHORTLISTED", "EXAM_TAKEN"], `Score of ${score} recorded.`)
  })
}

export async function decideApplication(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const decision = z.enum(["ADMITTED", "WAITLISTED", "NOT_ADMITTED"]).parse(form.get("decision"))
    const defaults = {
      ADMITTED:
        "Congratulations! Your child has been offered admission. Print the admission letter from the school and follow its instructions to accept.",
      WAITLISTED: "Your child is on the waiting list. The school will contact you if a place becomes available.",
      NOT_ADMITTED: "Thank you for applying. We are unable to offer a place this time.",
    }
    return update(
      form,
      { status: decision, message: text(form, "message") ?? defaults[decision] },
      ["SUBMITTED", "SHORTLISTED", "EXAM_TAKEN", "WAITLISTED", "ADMITTED", "NOT_ADMITTED"],
      decision === "ADMITTED" ? "Admission offered." : decision === "WAITLISTED" ? "Placed on the waiting list." : "Marked not admitted."
    )
  })
}

/** An admitted applicant becomes a student: their record, login and the parent's login are created. */
export async function enrolApplication(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("admissions.manage")
    const app = await prisma.application.findUniqueOrThrow({ where: { id: String(form.get("applicationId")) } })
    if (app.status !== "ADMITTED") return fail("Only an applicant offered admission can be enrolled.")
    const classArmId = text(form, "classArmId")
    if (!classArmId) return fail("Choose the class they join.")
    const arm = await prisma.classArm.findUniqueOrThrow({ where: { id: classArmId } })
    if (arm.level !== app.level)
      return fail(`They applied for ${app.level.slice(0, 3)} ${app.level.slice(3)}; choose a class at that level.`)
    // Claim the application first, so two people enrolling at once cannot both create a student.
    const claimed = await prisma.application.updateMany({
      where: { id: app.id, status: "ADMITTED" },
      data: { status: "ENROLLED", decidedById: user.id },
    })
    if (claimed.count === 0) return fail("This applicant was enrolled by someone else just now.")
    let enrolled
    try {
      enrolled = await enrolStudent({
        firstName: app.firstName,
        lastName: app.lastName,
        otherNames: app.otherNames,
        gender: app.gender,
        classArmId,
        houseId: text(form, "houseId"),
        isBoarder: app.boarder,
        dateOfBirth: app.dateOfBirth,
        parent: {
          email: app.parentEmail,
          name: app.parentEmail ? app.parentName : null,
          phone: app.parentPhone,
          relationship: app.relationship,
        },
      })
    } catch (error) {
      await prisma.application.update({ where: { id: app.id }, data: { status: "ADMITTED" } })
      throw error
    }
    const { student, summary } = enrolled
    await prisma.application.update({ where: { id: app.id }, data: { studentId: student.id } })
    await writeAudit({
      userId: user.id,
      action: "CREATE",
      entityType: "Student",
      entityId: student.id,
      detail: { fromApplication: app.number },
    })
    revalidatePath("/admissions")
    revalidatePath(`/admissions/${app.id}`)
    revalidatePath("/students")
    return ok(
      summary + (app.parentEmail ? "" : "\nNo parent email was given, so no parent login was made; add the parent under Parents."),
      { studentId: student.id }
    )
  })
}
