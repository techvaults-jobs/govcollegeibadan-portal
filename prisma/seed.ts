/**
 * Seeds the portal.
 *
 * Always (safe on every deploy, never overwrites): the first super admin when
 * none exists, the five houses, the class arms, subjects, a session with its
 * three terms, the boarder's resumption list and the settings row.
 *
 * With SEED_DEMO_DATA=true: staff of every role, parents, students, fees,
 * invoices and payments, first-term scores and published report cards, hostel
 * rooms, store products and orders, buttery items, cards and sales, so every
 * screen has something to show. Loads only into a database with no students.
 * Locally every demo login uses Demo-GCI-2026; in production it loads only when
 * SEED_DEMO_PASSWORD (10+ characters) is set, and every demo login uses that.
 *
 * Run: npm run db:seed   ·   npm run db:seed-demo
 */
import { PrismaClient, type Prisma, type ClassLevel, type SchoolUnit, type UserRole, type Weekday } from "@prisma/client"
import * as bcrypt from "bcryptjs"
import { gradeFor } from "../src/lib/grading"
import { generateInvoices } from "../src/lib/invoices"
import { compileClassReports, suggestedComment } from "../src/lib/reports"
import { recordOfflinePayment } from "../src/lib/payments"
import { chargeCard } from "../src/lib/wallet"
import { docNumber } from "../src/lib/doc-number"

const prisma = new PrismaClient()

const HOUSES = [
  {
    name: "Swanston",
    colour: "#1D4ED8",
    colourName: "Blue",
    founded: 1929,
    emblem: "A white swan on blue water",
    motto: "Order, Justice and Fairplay bring contentment",
  },
  {
    name: "Grier",
    colour: "#680009",
    colourName: "Maroon",
    founded: 1930,
    emblem: "A short shield with three flowers",
    motto: "Sapere Aude",
  },
  { name: "Field", colour: "#15803D", colourName: "Green", founded: 1948, emblem: "Palm Tree", motto: "Nil Desperandum" },
  { name: "Carr", colour: "#EA580C", colourName: "Orange", founded: 1949, emblem: "Eagle", motto: "Be Prepared" },
  { name: "Powell", colour: "#7E22CE", colourName: "Purple", founded: 1973, emblem: "Lion", motto: "From East and from West Came We" },
]

/** JSS I and JSS II are separate junior schools on the campus; each runs JSS 1–3. */
const ARMS: { level: ClassLevel; arm: string; unit: SchoolUnit }[] = [
  ...(["JSS1", "JSS2", "JSS3"] as ClassLevel[]).flatMap((level) => [
    { level, arm: "A", unit: "JSS_I" as SchoolUnit },
    { level, arm: "B", unit: "JSS_I" as SchoolUnit },
    { level, arm: "C", unit: "JSS_II" as SchoolUnit },
    { level, arm: "D", unit: "JSS_II" as SchoolUnit },
  ]),
  ...(["SSS1", "SSS2", "SSS3"] as ClassLevel[]).flatMap((level) => [
    { level, arm: "A", unit: "SSS" as SchoolUnit },
    { level, arm: "B", unit: "SSS" as SchoolUnit },
    { level, arm: "C", unit: "SSS" as SchoolUnit },
  ]),
]

const armName = (level: ClassLevel, arm: string) => `${level.slice(0, 3)} ${level.slice(3)}${arm}`

const SUBJECTS: { name: string; code: string; junior: boolean; senior: boolean; category: string }[] = [
  { name: "English Language", code: "ENG", junior: true, senior: true, category: "Core" },
  { name: "Mathematics", code: "MTH", junior: true, senior: true, category: "Core" },
  { name: "Civic Education", code: "CIV", junior: true, senior: true, category: "Core" },
  { name: "Basic Science", code: "BSC", junior: true, senior: false, category: "Core" },
  { name: "Basic Technology", code: "BTE", junior: true, senior: false, category: "Core" },
  { name: "Social Studies", code: "SOS", junior: true, senior: false, category: "Core" },
  { name: "Business Studies", code: "BUS", junior: true, senior: false, category: "Vocational" },
  { name: "Cultural and Creative Arts", code: "CCA", junior: true, senior: false, category: "Vocational" },
  { name: "Physical and Health Education", code: "PHE", junior: true, senior: false, category: "Core" },
  { name: "Computer Studies", code: "ICT", junior: true, senior: false, category: "Vocational" },
  { name: "Agricultural Science", code: "AGR", junior: true, senior: true, category: "Science" },
  { name: "Yoruba", code: "YOR", junior: true, senior: true, category: "Art" },
  { name: "French", code: "FRE", junior: true, senior: false, category: "Art" },
  { name: "Christian Religious Studies", code: "CRS", junior: true, senior: true, category: "Art" },
  { name: "Islamic Religious Studies", code: "IRS", junior: true, senior: true, category: "Art" },
  { name: "Physics", code: "PHY", junior: false, senior: true, category: "Science" },
  { name: "Chemistry", code: "CHM", junior: false, senior: true, category: "Science" },
  { name: "Biology", code: "BIO", junior: false, senior: true, category: "Science" },
  { name: "Further Mathematics", code: "FMT", junior: false, senior: true, category: "Science" },
  { name: "Technical Drawing", code: "TDR", junior: false, senior: true, category: "Science" },
  { name: "Economics", code: "ECO", junior: false, senior: true, category: "Commercial" },
  { name: "Government", code: "GOV", junior: false, senior: true, category: "Art" },
  { name: "Literature in English", code: "LIT", junior: false, senior: true, category: "Art" },
  { name: "Geography", code: "GEO", junior: false, senior: true, category: "Science" },
  { name: "Financial Accounting", code: "ACC", junior: false, senior: true, category: "Commercial" },
  { name: "Commerce", code: "COM", junior: false, senior: true, category: "Commercial" },
  { name: "Data Processing", code: "DPR", junior: false, senior: true, category: "Vocational" },
]

const CHECKLIST: { name: string; quantity: number; category: string; description?: string }[] = [
  { name: "Mattress (6ft × 3ft, 6 inches thick)", quantity: 1, category: "Bedding", description: "Covered with a white mattress cover" },
  { name: "White bedsheets", quantity: 3, category: "Bedding" },
  { name: "Pillow with white pillowcases", quantity: 1, category: "Bedding", description: "Two pillowcases" },
  { name: "Blanket", quantity: 1, category: "Bedding" },
  { name: "Treated mosquito net", quantity: 1, category: "Bedding" },
  { name: "Bucket with lid", quantity: 2, category: "Toiletries" },
  { name: "Towels", quantity: 2, category: "Toiletries" },
  { name: "Bathroom slippers", quantity: 1, category: "Toiletries" },
  { name: "Toiletries pack (soap, sponge, toothbrush, toothpaste, cream)", quantity: 1, category: "Toiletries" },
  { name: "Toilet rolls", quantity: 12, category: "Toiletries" },
  { name: "Laundry detergent (500g)", quantity: 2, category: "Toiletries" },
  {
    name: "Plate, cup, spoon and fork (plastic or stainless)",
    quantity: 1,
    category: "Kitchen",
    description: "Marked with the student's name",
  },
  { name: "Food flask", quantity: 1, category: "Kitchen" },
  { name: "Clothes hangers", quantity: 12, category: "Clothing" },
  { name: "School uniforms (complete sets)", quantity: 3, category: "Clothing" },
  { name: "House wear in house colour", quantity: 2, category: "Clothing" },
  { name: "School sportswear", quantity: 1, category: "Clothing" },
  { name: "Black sandals", quantity: 1, category: "Clothing", description: "One pair" },
  { name: "White canvas shoes", quantity: 1, category: "Clothing", description: "One pair" },
  { name: "Padlocks", quantity: 2, category: "General", description: "For locker and box" },
  { name: "Rechargeable torchlight", quantity: 1, category: "General" },
  { name: "Cutlass and hoe (labelled)", quantity: 1, category: "General", description: "For manual labour" },
  { name: "Broom", quantity: 1, category: "General" },
  { name: "Mathematical set", quantity: 1, category: "Study" },
  { name: "Bible or Qur'an", quantity: 1, category: "Study" },
]

async function seedBase() {
  // First admin. In production it comes only from the env; nothing is invented.
  const admins = await prisma.user.count({ where: { role: "SUPER_ADMIN" } })
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase()
  const password = process.env.SEED_ADMIN_PASSWORD
  if (admins === 0) {
    if (email && password && password.length >= 10) {
      await prisma.user.create({
        data: {
          email,
          name: "System Administrator",
          role: "SUPER_ADMIN",
          password: await bcrypt.hash(password, 10),
          mustChangePassword: true,
        },
      })
      console.log(`✔ Super admin created: ${email} (must change password at first sign-in)`)
    } else {
      console.warn("⚠ No super admin yet. Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (10+ characters) and restart.")
    }
  }

  for (const house of HOUSES) {
    await prisma.house.upsert({ where: { name: house.name }, create: house, update: {} })
  }
  for (const arm of ARMS) {
    await prisma.classArm.upsert({
      where: { level_arm: { level: arm.level, arm: arm.arm } },
      create: { name: armName(arm.level, arm.arm), level: arm.level, arm: arm.arm, unit: arm.unit },
      update: {},
    })
  }
  for (const subject of SUBJECTS) {
    await prisma.subject.upsert({
      where: { code: subject.code },
      create: { name: subject.name, code: subject.code, forJunior: subject.junior, forSenior: subject.senior, category: subject.category },
      update: {},
    })
  }

  // Offer every subject in every arm it belongs to. Existing assignments (and
  // their teachers) are left alone.
  const [arms, subjects] = await Promise.all([prisma.classArm.findMany(), prisma.subject.findMany()])
  const offered = arms.flatMap((arm) =>
    subjects.filter((s) => (arm.level.startsWith("SSS") ? s.forSenior : s.forJunior)).map((s) => ({ classArmId: arm.id, subjectId: s.id }))
  )
  await prisma.classSubject.createMany({ data: offered, skipDuplicates: true })

  if ((await prisma.academicSession.count()) === 0) {
    await prisma.academicSession.create({
      data: {
        name: "2026/2027",
        isCurrent: true,
        startsOn: new Date("2026-09-14"),
        endsOn: new Date("2027-07-23"),
        terms: {
          create: [
            {
              name: "FIRST",
              startsOn: new Date("2026-09-14"),
              endsOn: new Date("2026-12-11"),
              nextTermBegins: new Date("2027-01-05"),
              daysOpened: 62,
            },
            {
              name: "SECOND",
              isCurrent: true,
              startsOn: new Date("2027-01-05"),
              endsOn: new Date("2027-04-02"),
              nextTermBegins: new Date("2027-04-26"),
              daysOpened: 60,
            },
            { name: "THIRD", startsOn: new Date("2027-04-26"), endsOn: new Date("2027-07-23"), daysOpened: 60 },
          ],
        },
      },
    })
    console.log("✔ Session 2026/2027 created (Second Term current)")
  }

  // A starting bell schedule; the principal adjusts it under Timetable.
  if ((await prisma.period.count()) === 0) {
    await prisma.period.createMany({
      data: [
        ["Period 1", "08:00", "08:40"],
        ["Period 2", "08:40", "09:20"],
        ["Period 3", "09:20", "10:00"],
        ["Period 4", "10:00", "10:40"],
        ["Short break", "10:40", "11:00", true],
        ["Period 5", "11:00", "11:40"],
        ["Period 6", "11:40", "12:20"],
        ["Period 7", "12:20", "13:00"],
        ["Lunch break", "13:00", "13:40", true],
        ["Period 8", "13:40", "14:20"],
      ].map(([name, startsAt, endsAt, isBreak], i) => ({
        name: name as string,
        startsAt: startsAt as string,
        endsAt: endsAt as string,
        isBreak: Boolean(isBreak),
        sortOrder: i,
      })),
    })
    console.log("✔ Default bell schedule created (8 periods, 2 breaks)")
  }

  if ((await prisma.checklistItem.count()) === 0) {
    await prisma.checklistItem.createMany({ data: CHECKLIST.map((item, i) => ({ ...item, sortOrder: i })) })
  }
  await prisma.schoolSetting.upsert({
    where: { id: "school" },
    create: { id: "school", bankName: "To be set by the bursar", bankAccountName: "Government College Ibadan" },
    update: {},
  })
  console.log("✔ Base records in place: houses, classes, subjects, checklist, settings")
}

// ─── Demo data ─────────────────────────────────────────────────────────────

const FIRST = [
  "Adebayo",
  "Oluwaseun",
  "Tobiloba",
  "Ayomide",
  "Damilare",
  "Ifeoluwa",
  "Chukwuemeka",
  "Emeka",
  "Ibrahim",
  "Abdulrahman",
  "Femi",
  "Kolawole",
  "Tunde",
  "Segun",
  "Olumide",
  "Babatunde",
  "Kehinde",
  "Taiwo",
  "Oluwatobi",
  "Samuel",
  "David",
  "Daniel",
  "Joshua",
  "Michael",
  "Yusuf",
  "Mustapha",
  "Chinedu",
  "Obinna",
  "Uche",
  "Gbenga",
  "Opeyemi",
  "Toluwani",
  "Inioluwa",
  "Demilade",
  "Ayodeji",
  "Victor",
  "Praise",
  "Favour",
  "Emmanuel",
  "Akorede",
]
const LAST = [
  "Adeyemi",
  "Ogunleye",
  "Okafor",
  "Balogun",
  "Adebayo",
  "Olawale",
  "Akinola",
  "Afolabi",
  "Oyelaran",
  "Ladipo",
  "Bello",
  "Lawal",
  "Okonkwo",
  "Eze",
  "Adeleke",
  "Ajayi",
  "Babalola",
  "Ogundipe",
  "Fashola",
  "Oyewole",
  "Alabi",
  "Salami",
  "Ogunbiyi",
  "Adegoke",
  "Ilori",
  "Oladipo",
  "Ayodele",
  "Ojo",
  "Akande",
  "Olaniyan",
]

/** Deterministic pseudo-random numbers, so the demo looks the same every time. */
function rng(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

async function makeUser(data: { email?: string; username?: string; name: string; role: UserRole; phone?: string }, passwordHash: string) {
  const where = data.email ? { email: data.email } : { username: data.username! }
  return prisma.user.upsert({ where, create: { ...data, password: passwordHash }, update: {} })
}

async function seedDemo() {
  const chosen = process.env.SEED_DEMO_PASSWORD
  if (process.env.NODE_ENV === "production" && !(chosen && chosen.length >= 10)) {
    console.warn("⚠ Demo data not loaded: in production it needs SEED_DEMO_PASSWORD (10+ characters).")
    return
  }
  if (await prisma.student.count()) {
    console.log("• Demo data skipped: students already exist.")
    return
  }
  const random = rng(1929)
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)]
  const passwordText = chosen || "Demo-GCI-2026"
  const demoPassword = await bcrypt.hash(passwordText, 10)
  /** A time on one of the last `days` days, so the dashboard shows recent activity. */
  const recent = (days: number) => new Date(Date.now() - Math.floor(random() * days) * 86_400_000 - Math.floor(random() * 6) * 3_600_000)

  // Staff of every role.
  const staffSpecs: { email: string; name: string; role: UserRole; designation: string; title: string }[] = [
    { email: "principal@gci.demo", name: "Remi Adelabu", role: "PRINCIPAL", designation: "Principal, Senior School", title: "Mr" },
    { email: "bursar@gci.demo", name: "Folake Ogunsanya", role: "BURSAR", designation: "Bursar", title: "Mrs" },
    { email: "housemaster@gci.demo", name: "Kunle Adeniran", role: "HOUSE_MASTER", designation: "Swanston House Master", title: "Mr" },
    { email: "store@gci.demo", name: "Bisi Alade", role: "STORE_KEEPER", designation: "Store Keeper", title: "Mrs" },
    { email: "buttery@gci.demo", name: "Sola Akintola", role: "BUTTERY_OPERATOR", designation: "Buttery Manager", title: "Mr" },
  ]
  const teacherNames = [
    "Adewale Oyediran",
    "Chioma Nwosu",
    "Rasheed Akanbi",
    "Yetunde Ojo",
    "Peter Okoro",
    "Hauwa Abdullahi",
    "Tayo Bamidele",
    "Grace Ekpo",
    "Lanre Ogunbanjo",
    "Funmi Adeoye",
  ]
  teacherNames.forEach((name, i) =>
    staffSpecs.push({
      email: i === 0 ? "teacher@gci.demo" : `teacher${i + 1}@gci.demo`,
      name,
      role: "TEACHER",
      designation: "Subject Teacher",
      title: i % 2 ? "Mrs" : "Mr",
    })
  )
  await makeUser({ email: "admin@gci.demo", name: "Demo Administrator", role: "SUPER_ADMIN" }, demoPassword)
  const staff = []
  for (const [i, spec] of staffSpecs.entries()) {
    const user = await makeUser({ email: spec.email, name: spec.name, role: spec.role }, demoPassword)
    staff.push(
      await prisma.staff.upsert({
        where: { userId: user.id },
        create: { userId: user.id, staffNo: `GCI/STF/${String(i + 1).padStart(3, "0")}`, title: spec.title, designation: spec.designation },
        update: {},
      })
    )
  }
  const teachers = staff.slice(5)
  const houseMaster = staff[2]
  await prisma.house.update({ where: { name: "Swanston" }, data: { houseMasterId: houseMaster.id } })

  // Teachers for subjects and form classes, spread round-robin.
  const arms = await prisma.classArm.findMany({ orderBy: [{ level: "asc" }, { arm: "asc" }] })
  for (const [i, arm] of arms.entries()) {
    await prisma.classArm.update({ where: { id: arm.id }, data: { formTeacherId: teachers[i % teachers.length].id } })
  }
  const offerings = await prisma.classSubject.findMany({ include: { subject: true } })
  const subjectTeacher = new Map<string, string>()
  for (const offering of offerings) {
    if (!subjectTeacher.has(offering.subjectId)) subjectTeacher.set(offering.subjectId, teachers[subjectTeacher.size % teachers.length].id)
    await prisma.classSubject.update({ where: { id: offering.id }, data: { teacherId: subjectTeacher.get(offering.subjectId) } })
  }

  // Students: six per arm, mostly boarders, with a parent each (some siblings share a parent).
  const houses = await prisma.house.findMany()
  const parents: { id: string; lastName: string }[] = []
  let admission = 1
  for (const arm of arms) {
    for (let i = 0; i < 6; i++) {
      const lastName = pick(LAST)
      const firstName = pick(FIRST)
      const year = 2027 - Number(arm.level.slice(3)) - (arm.level.startsWith("SSS") ? 3 : 0)
      const admissionNo = `GCI/${year}/${String(admission++).padStart(4, "0")}`
      const shareParent = parents.find((p) => p.lastName === lastName && random() < 0.5)
      let parentId = shareParent?.id
      if (!parentId) {
        const n = parents.length + 1
        const user = await makeUser(
          {
            email: n === 1 ? "parent@gci.demo" : `parent${n}@gci.demo`,
            name: `${pick(["Mr", "Mrs", "Dr", "Chief"])} ${pick(FIRST)} ${lastName}`,
            role: "PARENT",
            phone: `080${String(30000000 + n * 7919).slice(0, 8)}`,
          },
          demoPassword
        )
        const parent = await prisma.parent.create({ data: { userId: user.id, address: "Ibadan, Oyo State" } })
        parents.push({ id: parent.id, lastName })
        parentId = parent.id
      }
      const studentUser = await makeUser(
        { username: admissionNo.toLowerCase(), name: `${firstName} ${lastName}`, role: "STUDENT" },
        demoPassword
      )
      await prisma.student.create({
        data: {
          userId: studentUser.id,
          admissionNo,
          firstName,
          lastName,
          classArmId: arm.id,
          houseId: pick(houses).id,
          isBoarder: random() < 0.85,
          stateOfOrigin: pick(["Oyo", "Ogun", "Lagos", "Osun", "Ondo", "Kwara", "Enugu", "Kano"]),
          guardians: { create: { parentId, relationship: "Parent", isPrimary: true } },
        },
      })
    }
  }
  console.log(`✔ ${admission - 1} demo students, ${parents.length} parents, ${staff.length} staff`)

  // First-term scores, compiled and published; second term is current and billed.
  const terms = await prisma.term.findMany({ include: { session: true } })
  const first = terms.find((t) => t.name === "FIRST")!
  const second = terms.find((t) => t.name === "SECOND")!
  for (const arm of arms) {
    const [students, armSubjects] = await Promise.all([
      prisma.student.findMany({ where: { classArmId: arm.id } }),
      prisma.classSubject.findMany({ where: { classArmId: arm.id }, include: { subject: true } }),
    ])
    const rows = students.flatMap((student) => {
      const ability = 0.45 + random() * 0.45
      // Seniors take nine subjects; juniors take them all except one religion.
      const taken = arm.level.startsWith("SSS")
        ? armSubjects.filter((s) => s.subject.category === "Core" || random() < 0.35).slice(0, 9)
        : armSubjects.filter((s) => s.subject.code !== (random() < 0.5 ? "CRS" : "IRS"))
      return taken.map((offering) => {
        const ca1 = Math.round(Math.min(20, Math.max(4, 20 * (ability + (random() - 0.5) * 0.3))))
        const ca2 = Math.round(Math.min(20, Math.max(4, 20 * (ability + (random() - 0.5) * 0.3))))
        const exam = Math.round(Math.min(60, Math.max(10, 60 * (ability + (random() - 0.5) * 0.35))))
        const total = ca1 + ca2 + exam
        const { grade, remark } = gradeFor(total, arm.level)
        return {
          studentId: student.id,
          subjectId: offering.subjectId,
          termId: first.id,
          ca1,
          ca2,
          exam,
          total,
          grade,
          remark,
          enteredById: offering.teacherId,
        }
      })
    })
    await prisma.score.createMany({ data: rows })
    await compileClassReports(first.id, arm.id)
  }
  const reports = await prisma.termReport.findMany({ where: { termId: first.id } })
  for (const report of reports) {
    await prisma.termReport.update({
      where: { id: report.id },
      data: {
        formTeacherComment: suggestedComment(report.average),
        principalComment: report.average >= 50 ? "Promising. Keep it up." : "Must improve next term.",
        timesPresent: 55 + Math.floor(random() * 8),
        traits: {
          Punctuality: 3 + Math.floor(random() * 3),
          Neatness: 3 + Math.floor(random() * 3),
          Honesty: 4 + Math.floor(random() * 2),
          Sports: 2 + Math.floor(random() * 4),
        },
        status: "PUBLISHED",
        publishedAt: new Date("2026-12-12"),
      },
    })
  }
  console.log(`✔ First-term results published for ${reports.length} students`)

  // Second-term fees. Amounts are examples for the demo; the bursar sets real ones.
  const N = (naira: number) => naira * 100
  await prisma.feeItem.createMany({
    data: [
      { termId: second.id, name: "Tuition", category: "TUITION", amountKobo: N(150_000) },
      { termId: second.id, name: "Boarding & Feeding", category: "HOSTEL", amountKobo: N(250_000), audience: "BOARDERS" },
      { termId: second.id, name: "PTA Levy", category: "PTA_LEVY", amountKobo: N(10_000) },
      { termId: second.id, name: "Development Levy", category: "DEVELOPMENT_LEVY", amountKobo: N(25_000) },
      { termId: second.id, name: "ICT & E-learning", category: "ICT", amountKobo: N(15_000) },
      { termId: second.id, name: "Medical", category: "MEDICAL", amountKobo: N(10_000) },
      { termId: second.id, name: "Sports", category: "SPORTS", amountKobo: N(5_000) },
      { termId: second.id, name: "WAEC / NECO Registration", category: "EXAMINATION", amountKobo: N(45_000), levels: ["SSS3"] },
      { termId: second.id, name: "BECE Registration", category: "EXAMINATION", amountKobo: N(20_000), levels: ["JSS3"] },
    ],
  })
  await generateInvoices(second.id)

  // Some families have paid: some in full, some in part (recorded by the bursar).
  const bursar = await prisma.user.findUniqueOrThrow({ where: { email: "bursar@gci.demo" } })
  const invoices = await prisma.invoice.findMany({ where: { termId: second.id } })
  for (const invoice of invoices) {
    const roll = random()
    if (roll < 0.35) {
      await recordOfflinePayment({
        purpose: "INVOICE",
        channel: "BANK_TRANSFER",
        amountKobo: invoice.totalKobo,
        invoiceId: invoice.id,
        recordedById: bursar.id,
        paidAt: recent(12),
        note: "Demo: transfer seen on statement",
      })
    } else if (roll < 0.6) {
      await recordOfflinePayment({
        purpose: "INVOICE",
        channel: "CASH",
        amountKobo: Math.round(invoice.totalKobo * 0.6),
        invoiceId: invoice.id,
        recordedById: bursar.id,
        paidAt: recent(12),
        note: "Demo: first instalment",
      })
    }
  }
  console.log(`✔ ${invoices.length} second-term invoices, some paid`)

  // Rooms for second-term boarders: four to a room, two bunks each.
  const boardersByHouse = await prisma.student.findMany({
    where: { isBoarder: true },
    orderBy: [{ houseId: "asc" }, { admissionNo: "asc" }],
  })
  const filled = new Map<string, number>()
  await prisma.hostelAllocation.createMany({
    data: boardersByHouse.map((student) => {
      const n = filled.get(student.houseId!) ?? 0
      filled.set(student.houseId!, n + 1)
      return {
        studentId: student.id,
        termId: second.id,
        houseId: student.houseId!,
        room: `Room ${Math.floor(n / 4) + 1}`,
        bed: `${Math.floor((n % 4) / 2) + 1}${n % 2 ? "B" : "A"}`,
      }
    }),
  })

  // Store catalogue.
  const products = [
    { name: "School shirt (white)", sku: "UNI-SHIRT", category: "UNIFORM", price: 8_500, stock: 120, sizes: ["S", "M", "L", "XL"] },
    {
      name: "Khaki shorts (Junior)",
      sku: "UNI-SHORTS",
      category: "UNIFORM",
      price: 7_500,
      stock: 80,
      sizes: ["S", "M", "L"],
      levels: ["JSS1", "JSS2", "JSS3"],
    },
    {
      name: "Khaki trousers (Senior)",
      sku: "UNI-TROUSERS",
      category: "UNIFORM",
      price: 9_500,
      stock: 70,
      sizes: ["28", "30", "32", "34"],
      levels: ["SSS1", "SSS2", "SSS3"],
    },
    { name: "School blazer", sku: "UNI-BLAZER", category: "UNIFORM", price: 35_000, stock: 25, sizes: ["S", "M", "L", "XL"] },
    { name: "School tie", sku: "UNI-TIE", category: "UNIFORM", price: 3_500, stock: 150, sizes: [] },
    { name: "School belt", sku: "UNI-BELT", category: "UNIFORM", price: 3_000, stock: 140, sizes: [] },
    { name: "House T-shirt", sku: "SPT-HOUSE", category: "SPORTSWEAR", price: 6_000, stock: 200, sizes: ["S", "M", "L", "XL"] },
    { name: "Sportswear set", sku: "SPT-SET", category: "SPORTSWEAR", price: 10_000, stock: 90, sizes: ["S", "M", "L", "XL"] },
    { name: "New General Mathematics JSS 1", sku: "BK-NGM-J1", category: "BOOK", price: 4_500, stock: 60, sizes: [], levels: ["JSS1"] },
    { name: "Basic Science for JSS 2", sku: "BK-BSC-J2", category: "BOOK", price: 4_200, stock: 55, sizes: [], levels: ["JSS2"] },
    {
      name: "New School Physics (SSS)",
      sku: "BK-PHY-S",
      category: "BOOK",
      price: 6_800,
      stock: 40,
      sizes: [],
      levels: ["SSS1", "SSS2", "SSS3"],
    },
    { name: "Exercise books (pack of 20)", sku: "STN-EXB20", category: "STATIONERY", price: 6_000, stock: 300, sizes: [] },
    { name: "Mathematical set", sku: "STN-MATHSET", category: "STATIONERY", price: 2_500, stock: 100, sizes: [] },
    { name: "Mattress cover (white)", sku: "HST-MCOVER", category: "HOSTEL_ITEM", price: 5_500, stock: 60, sizes: [] },
  ] as const
  for (const p of products) {
    await prisma.product.create({
      data: {
        name: p.name,
        sku: p.sku,
        category: p.category,
        priceKobo: N(p.price),
        stock: p.stock,
        sizes: [...p.sizes],
        levels: "levels" in p ? [...p.levels] : [],
      },
    })
  }

  // Store orders from parents: some waiting to be packed, some ready, some collected.
  const catalogue = await prisma.product.findMany()
  const storeKeeper = await prisma.user.findUniqueOrThrow({ where: { email: "store@gci.demo" } })
  const shoppers = await prisma.student.findMany({
    take: 18,
    orderBy: { admissionNo: "asc" },
    include: { classArm: true, guardians: { include: { parent: true } } },
  })
  for (const [i, student] of shoppers.entries()) {
    const fits = catalogue.filter((p) => p.levels.length === 0 || (student.classArm && p.levels.includes(student.classArm.level)))
    const lines = [pick(fits), pick(fits)]
      .filter((p, j, all) => all.findIndex((q) => q.id === p.id) === j)
      .map((p) => ({
        productId: p.id,
        quantity: 1 + Math.floor(random() * 2),
        size: p.sizes.length ? pick(p.sizes) : null,
        unitPriceKobo: p.priceKobo,
      }))
    const totalKobo = lines.reduce((sum, l) => sum + l.quantity * l.unitPriceKobo, 0)
    const order = await prisma.storeOrder.create({
      data: {
        number: docNumber("ORD"),
        studentId: student.id,
        placedById: student.guardians[0]?.parent.userId ?? storeKeeper.id,
        totalKobo,
        createdAt: recent(10),
        items: { create: lines },
      },
    })
    if (i % 6 === 5) continue // left unpaid
    await recordOfflinePayment({
      purpose: "STORE_ORDER",
      channel: "POS",
      amountKobo: totalKobo,
      orderId: order.id,
      recordedById: storeKeeper.id,
      paidAt: recent(7),
      note: "Demo: paid at the store",
    })
    if (i % 3 === 1) await prisma.storeOrder.update({ where: { id: order.id }, data: { status: "READY" } })
    if (i % 3 === 2)
      await prisma.storeOrder.update({
        where: { id: order.id },
        data: { status: "COLLECTED", collectedAt: recent(3), handedById: storeKeeper.id },
      })
  }

  const butteryItems = [
    ["Gala sausage roll", 500, "Snacks"],
    ["Digestive biscuits", 400, "Snacks"],
    ["Plantain chips", 300, "Snacks"],
    ["Meat pie", 800, "Snacks"],
    ["Bottled water (75cl)", 300, "Drinks"],
    ["Pure water (sachet)", 50, "Drinks"],
    ["Malt drink", 600, "Drinks"],
    ["Soft drink (35cl)", 500, "Drinks"],
    ["Milk sachet", 250, "Provisions"],
    ["Chocolate drink sachet", 200, "Provisions"],
    ["Sliced bread", 1_200, "Provisions"],
    ["Noodles (cooked)", 900, "Food"],
  ] as const
  await prisma.butteryItem.createMany({
    data: butteryItems.map(([name, price, category]) => ({ name, priceKobo: N(price), category, stock: 200 })),
  })

  // Buttery cards for boarders, PIN 2580 in the demo.
  const pinHash = await bcrypt.hash("2580", 10)
  const boarders = await prisma.student.findMany({ where: { isBoarder: true }, take: 40, orderBy: { admissionNo: "asc" } })
  for (const [i, student] of boarders.entries()) {
    await prisma.wallet.create({
      data: { studentId: student.id, cardNumber: `62010000${String(i + 1).padStart(4, "0")}`, pinHash, dailyLimitKobo: N(3_000) },
    })
  }
  const wallets = await prisma.wallet.findMany()
  for (const wallet of wallets.slice(0, 25)) {
    await recordOfflinePayment({
      purpose: "WALLET_TOPUP",
      channel: "CASH",
      amountKobo: N(10_000),
      walletId: wallet.id,
      recordedById: bursar.id,
      note: "Demo opening top-up",
    })
  }

  // Today's buttery sales on the funded cards, through the same till code as the operator.
  const operator = await prisma.user.findUniqueOrThrow({ where: { email: "buttery@gci.demo" } })
  const menu = await prisma.butteryItem.findMany()
  for (const wallet of wallets.slice(0, 18)) {
    await chargeCard({
      cardNumber: wallet.cardNumber,
      pin: "2580",
      items: [pick(menu), pick(menu)]
        .filter((item, j, all) => all.findIndex((x) => x.id === item.id) === j)
        .map((item) => ({ itemId: item.id, qty: 1 })),
      operatorId: operator.id,
    }).catch((error) => console.warn(`• Demo sale skipped: ${error.message}`))
  }

  const admin = await prisma.user.findFirst({ where: { role: { in: ["SUPER_ADMIN", "PRINCIPAL"] } } })
  if (admin) {
    await prisma.announcement.createMany({
      data: [
        {
          title: "Resumption for Second Term",
          body: "Boarders resume on Monday 4th January 2027 from 9am. Day students resume on Tuesday 5th January. Please complete fee payment and bring every item on the boarder's list.",
          audience: "EVERYONE",
          isPinned: true,
          createdById: admin.id,
        },
        {
          title: "First Term results are out",
          body: "First Term 2026/2027 report cards are published. Parents can view and print them under Results.",
          audience: "PARENTS",
          createdById: admin.id,
        },
      ],
    })
  }
  console.log("✔ Store, buttery items, cards and announcements created")
  console.log(
    `\nDemo logins (password ${chosen ? "from SEED_DEMO_PASSWORD" : passwordText}): admin@gci.demo, principal@gci.demo, bursar@gci.demo, teacher@gci.demo, housemaster@gci.demo, store@gci.demo, buttery@gci.demo, parent@gci.demo; students sign in with admission number, e.g. gci/2026/0001. Buttery card PIN: 2580.`
  )
}

/**
 * Demo timetables and first-term registers, added once to a demo database
 * (one that has the demo principal), even one seeded before these existed.
 */
async function seedDemoExtras() {
  const chosen = process.env.SEED_DEMO_PASSWORD
  if (process.env.NODE_ENV === "production" && !(chosen && chosen.length >= 10)) return
  if (!(await prisma.user.findUnique({ where: { email: "principal@gci.demo" } }))) return
  const random = rng(2026)

  if ((await prisma.timetableSlot.count()) === 0) {
    // Enough teachers for a real week: one per subject per year group.
    const passwordHash = await bcrypt.hash(chosen || "Demo-GCI-2026", 10)
    const existing = await prisma.staff.count({ where: { user: { role: "TEACHER" } } })
    for (let n = existing + 1; n <= 40; n++) {
      const user = await makeUser(
        { email: `teacher${n}@gci.demo`, name: `${FIRST[(n * 7) % FIRST.length]} ${LAST[(n * 11) % LAST.length]}`, role: "TEACHER" },
        passwordHash
      )
      await prisma.staff.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id,
          staffNo: `GCI/STF/${String(100 + n).padStart(3, "0")}`,
          title: n % 2 ? "Mrs" : "Mr",
          designation: "Subject Teacher",
        },
        update: {},
      })
    }
    const teachers = await prisma.staff.findMany({ where: { user: { role: "TEACHER" } }, orderBy: { staffNo: "asc" } })
    const offerings = await prisma.classSubject.findMany({ include: { classArm: true, subject: true } })
    const byLevelSubject = new Map<string, string>()
    for (const o of offerings) {
      const key = `${o.classArm.level}:${o.subjectId}`
      if (!byLevelSubject.has(key)) byLevelSubject.set(key, teachers[byLevelSubject.size % teachers.length].id)
      await prisma.classSubject.update({ where: { id: o.id }, data: { teacherId: byLevelSubject.get(key) } })
    }

    const periods = (await prisma.period.findMany({ where: { isBreak: false }, orderBy: { startsAt: "asc" } })).map((p) => p.id)
    const days: Weekday[] = ["MON", "TUE", "WED", "THU", "FRI"]
    const busy = new Set<string>()
    const arms = await prisma.classArm.findMany({ orderBy: [{ level: "asc" }, { arm: "asc" }] })
    const slots: { classArmId: string; day: Weekday; periodId: string; classSubjectId: string }[] = []
    for (const arm of arms) {
      const mine = await prisma.classSubject.findMany({ where: { classArmId: arm.id }, include: { subject: true } })
      const left = new Map(mine.map((o) => [o.id, ["ENG", "MTH"].includes(o.subject.code) ? 5 : 2]))
      for (const day of days) {
        const todayCount = new Map<string, number>()
        for (const periodId of periods) {
          const choice = mine
            .filter(
              (o) =>
                (left.get(o.id) ?? 0) > 0 &&
                (todayCount.get(o.id) ?? 0) < 2 &&
                !(o.teacherId && busy.has(`${o.teacherId}:${day}:${periodId}`))
            )
            .sort((a, b) => left.get(b.id)! - left.get(a.id)! || random() - 0.5)[0]
          if (!choice) continue
          left.set(choice.id, left.get(choice.id)! - 1)
          todayCount.set(choice.id, (todayCount.get(choice.id) ?? 0) + 1)
          if (choice.teacherId) busy.add(`${choice.teacherId}:${day}:${periodId}`)
          slots.push({ classArmId: arm.id, day, periodId, classSubjectId: choice.id })
        }
      }
    }
    await prisma.timetableSlot.createMany({ data: slots })
    console.log(`✔ Demo timetables: ${slots.length} lessons across ${arms.length} classes, ${teachers.length} teachers`)
  }

  if ((await prisma.schoolEvent.count()) === 0) {
    const principal = await prisma.user.findUniqueOrThrow({ where: { email: "principal@gci.demo" } })
    const d = (iso: string) => new Date(`${iso}T00:00:00Z`)
    await prisma.schoolEvent.createMany({
      data: (
        [
          { title: "New Year's Day", category: "HOLIDAY", startsOn: d("2027-01-01") },
          {
            title: "Staff meeting before resumption",
            category: "MEETING",
            startsOn: d("2027-01-02"),
            audience: "STAFF",
            description: "Staff room, 10am.",
          },
          {
            title: "Boarders resume",
            category: "ACADEMIC",
            startsOn: d("2027-01-04"),
            description: "From 9am. Bring every item on the boarder's list.",
          },
          {
            title: "PTA general meeting",
            category: "MEETING",
            startsOn: d("2027-01-23"),
            audience: "PARENTS",
            description: "School hall, 11am.",
          },
          { title: "Mid-term break", category: "HOLIDAY", startsOn: d("2027-02-11"), endsOn: d("2027-02-15") },
          {
            title: "Inter-house sports",
            category: "SPORTS",
            startsOn: d("2027-02-26"),
            description: "Main field from 8am. Parents are welcome.",
          },
          { title: "Second term examinations", category: "EXAM", startsOn: d("2027-03-15"), endsOn: d("2027-03-24") },
          { title: "Easter break", category: "HOLIDAY", startsOn: d("2027-03-26"), endsOn: d("2027-03-29") },
        ] as Omit<Prisma.SchoolEventCreateManyInput, "createdById">[]
      ).map((e) => ({ ...e, createdById: principal.id })),
    })
    console.log("✔ Demo calendar events for second term")
  }

  if (!(await prisma.user.findUnique({ where: { email: "nurse@gci.demo" } }))) {
    const nurse = await makeUser(
      { email: "nurse@gci.demo", name: "Grace Olatunji", role: "NURSE" },
      await bcrypt.hash(chosen || "Demo-GCI-2026", 10)
    )
    await prisma.staff.upsert({
      where: { userId: nurse.id },
      create: { userId: nurse.id, staffNo: "GCI/STF/090", title: "Mrs", designation: "School Nurse" },
      update: {},
    })
    const boarders = await prisma.student.findMany({
      where: { isBoarder: true, status: "ACTIVE" },
      take: 6,
      orderBy: { admissionNo: "desc" },
    })
    const visits: [string, string, "RETURNED_TO_CLASS" | "RESTING_IN_SICK_BAY" | "REFERRED_TO_HOSPITAL", number, number | null][] = [
      ["Headache", "Paracetamol 500mg, water, 30 minutes' rest", "RETURNED_TO_CLASS", 1, 36.9],
      ["Fever and body pains", "Malaria test positive; antimalarial started", "RESTING_IN_SICK_BAY", 0, 38.6],
      ["Sprained ankle at football", "Ice pack, bandage", "RETURNED_TO_CLASS", 3, null],
      ["Stomach ache", "Antacid, light diet", "RETURNED_TO_CLASS", 5, 37.1],
      ["Asthma attack", "Inhaler; referred for review", "REFERRED_TO_HOSPITAL", 0, 37.4],
      ["Cough and catarrh", "Cough syrup, steam inhalation", "RESTING_IN_SICK_BAY", 0, 37.8],
    ]
    await prisma.sickBayVisit.createMany({
      data: boarders.map((b, i) => {
        const [complaint, treatment, outcome, daysAgo, temperature] = visits[i % visits.length]
        const seenAt = new Date(Date.now() - daysAgo * 86_400_000 - (i + 1) * 3_600_000)
        return {
          studentId: b.id,
          complaint,
          treatment,
          outcome,
          temperature,
          seenAt,
          dischargedAt: outcome === "RETURNED_TO_CLASS" ? seenAt : null,
          recordedById: nurse.id,
        }
      }),
    })
    console.log("✔ Demo nurse (nurse@gci.demo) and sick bay visits")
  }

  if ((await prisma.exeat.count()) === 0) {
    const master = await prisma.user.findUniqueOrThrow({ where: { email: "housemaster@gci.demo" } })
    const boarders = await prisma.student.findMany({
      where: { isBoarder: true, status: "ACTIVE", guardians: { some: {} } },
      include: { guardians: { include: { parent: true } } },
      orderBy: { admissionNo: "asc" },
      skip: 10,
      take: 5,
    })
    const hour = 3_600_000
    const at = (hours: number) => new Date(Math.round((Date.now() + hours * hour) / hour) * hour)
    const plans = [
      { status: "REQUESTED", leave: 48, back: 96, reason: "Dental appointment in Ibadan" },
      { status: "REQUESTED", leave: 72, back: 80, reason: "Grandmother's 80th birthday" },
      { status: "APPROVED", leave: 20, back: 30, reason: "Eye test at UCH" },
      { status: "OUT", leave: -30, back: -4, reason: "Family wedding" },
      { status: "RETURNED", leave: -120, back: -96, reason: "Visa interview in Lagos" },
    ] as const
    await prisma.exeat.createMany({
      data: boarders.map((b, i) => {
        const plan = plans[i]
        const parent = b.guardians[0].parent
        return {
          number: docNumber("EXT"),
          studentId: b.id,
          reason: plan.reason,
          leaveAt: at(plan.leave),
          returnBy: at(plan.back),
          collectorName: `Mr ${b.lastName}`,
          collectorPhone: "08030000000",
          status: plan.status,
          requestedById: parent.userId,
          decidedById: plan.status === "REQUESTED" ? null : master.id,
          checkedOutAt: plan.status === "OUT" || plan.status === "RETURNED" ? at(plan.leave) : null,
          checkedInAt: plan.status === "RETURNED" ? at(plan.back - 1) : null,
        }
      }),
    })
    console.log("✔ Demo exeats in every state")
  }

  if (!(await prisma.user.findUnique({ where: { email: "security@gci.demo" } }))) {
    const guard = await makeUser(
      { email: "security@gci.demo", name: "Musa Abubakar", role: "SECURITY" },
      await bcrypt.hash(chosen || "Demo-GCI-2026", 10)
    )
    await prisma.staff.upsert({
      where: { userId: guard.id },
      create: { userId: guard.id, staffNo: "GCI/STF/091", title: "Mr", designation: "Head of Security" },
      update: {},
    })
    const visited = await prisma.student.findFirst({ where: { status: "ACTIVE" }, orderBy: { admissionNo: "asc" } })
    const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000)
    await prisma.visitor.createMany({
      data: [
        {
          name: "Mrs Funke Adebayo",
          phone: "08023456789",
          purpose: "Parent visit",
          toSee: "House master",
          studentId: visited?.id,
          badgeNo: "V01",
          signedInAt: hoursAgo(1),
        },
        {
          name: "Chidi Eze",
          phone: "08134567890",
          purpose: "Delivery",
          toSee: "School store",
          vehicle: "LND 452 XA",
          badgeNo: "V02",
          signedInAt: hoursAgo(5),
        },
        { name: "Dr Bola Akin", purpose: "Official", toSee: "Principal", signedInAt: hoursAgo(26), signedOutAt: hoursAgo(25) },
        {
          name: "Kunle Ojo",
          phone: "07055512345",
          purpose: "Interview",
          toSee: "Bursary",
          signedInAt: hoursAgo(3),
          signedOutAt: hoursAgo(2),
        },
      ].map((v) => ({ ...v, recordedById: guard.id })),
    })
    console.log("✔ Demo security (security@gci.demo) and visitors")
  }

  if ((await prisma.leaveRequest.count()) === 0) {
    const [t2, t3, t4] = await Promise.all(
      ["teacher2@gci.demo", "teacher3@gci.demo", "teacher4@gci.demo"].map((email) => prisma.staff.findFirst({ where: { user: { email } } }))
    )
    const principal = await prisma.user.findUniqueOrThrow({ where: { email: "principal@gci.demo" } })
    const day = (offset: number) => {
      const d = new Date(`${new Date(Date.now() + 3_600_000).toISOString().slice(0, 10)}T00:00:00Z`)
      return new Date(d.getTime() + offset * 86_400_000)
    }
    const rows = [
      t2 && {
        staffId: t2.id,
        type: "CASUAL" as const,
        startsOn: day(5),
        endsOn: day(6),
        days: 2,
        reason: "Family event in Abeokuta",
        coverNote: "Mr Akanbi will cover JSS 2 Maths",
      },
      t3 && {
        staffId: t3.id,
        type: "SICK" as const,
        startsOn: day(-1),
        endsOn: day(3),
        days: 3,
        reason: "Malaria, doctor's note attached",
        status: "APPROVED" as const,
        decidedById: principal.id,
      },
      t4 && {
        staffId: t4.id,
        type: "STUDY" as const,
        startsOn: day(14),
        endsOn: day(18),
        days: 5,
        reason: "WAEC examiners' coordination",
        status: "APPROVED" as const,
        decidedById: principal.id,
      },
    ].filter((r): r is NonNullable<typeof r> => Boolean(r))
    await prisma.leaveRequest.createMany({ data: rows })
    console.log("✔ Demo staff leave")
  }

  if (!(await prisma.user.findUnique({ where: { email: "librarian@gci.demo" } }))) {
    const librarian = await makeUser(
      { email: "librarian@gci.demo", name: "Esther Adewumi", role: "LIBRARIAN" },
      await bcrypt.hash(chosen || "Demo-GCI-2026", 10)
    )
    await prisma.staff.upsert({
      where: { userId: librarian.id },
      create: { userId: librarian.id, staffNo: "GCI/STF/092", title: "Mrs", designation: "Librarian" },
      update: {},
    })
    const books: [string, string, string, string, number][] = [
      ["Things Fall Apart", "Chinua Achebe", "Fiction", "A1", 6],
      ["Arrow of God", "Chinua Achebe", "Fiction", "A1", 3],
      ["The Lion and the Jewel", "Wole Soyinka", "Fiction", "A2", 4],
      ["Half of a Yellow Sun", "Chimamanda Ngozi Adichie", "Fiction", "A2", 3],
      ["The Joys of Motherhood", "Buchi Emecheta", "Fiction", "A3", 2],
      ["Purple Hibiscus", "Chimamanda Ngozi Adichie", "Fiction", "A3", 4],
      ["New General Mathematics SS1", "M. F. Macrae", "Mathematics", "M1", 10],
      ["Further Mathematics Project", "Tuttuh-Adegun", "Mathematics", "M1", 4],
      ["New School Physics", "M. W. Anyakoha", "Sciences", "S1", 6],
      ["New School Chemistry", "Osei Yaw Ababio", "Sciences", "S1", 6],
      ["Modern Biology", "Sarojini Ramalingam", "Sciences", "S2", 6],
      ["Oxford Advanced Learner's Dictionary", "A. S. Hornby", "Reference", "R1", 3],
      ["Atlas for Nigeria", "Macmillan", "Reference", "R1", 2],
      ["Countdown to WASSCE English", "Ayo Akano", "English", "E1", 5],
      ["A History of Nigeria", "Toyin Falola", "History", "H1", 2],
      ["Ìtàn Àròsọ Yorùbá", "D. O. Fagunwa", "Languages", "L1", 3],
    ]
    await prisma.book.createMany({
      data: books.map(([title, author, category, shelf, copies]) => ({ title, author, category, shelf, copies })),
    })
    const catalogue = await prisma.book.findMany({ orderBy: { title: "asc" } })
    const readers = await prisma.student.findMany({ where: { status: "ACTIVE" }, orderBy: { admissionNo: "asc" }, take: 8 })
    const day = (offset: number) =>
      new Date(new Date(`${new Date(Date.now() + 3_600_000).toISOString().slice(0, 10)}T00:00:00Z`).getTime() + offset * 86_400_000)
    await prisma.bookLoan.createMany({
      data: readers.map((r, i) => ({
        bookId: catalogue[(i * 3) % catalogue.length].id,
        studentId: r.id,
        borrowedAt: day(-10 - i * 2),
        dueOn: day(4 - i * 2),
        returnedAt: i === 7 ? day(-1) : null,
        issuedById: librarian.id,
      })),
    })
    console.log("✔ Demo librarian (librarian@gci.demo), books and loans")
  }

  if ((await prisma.student.count({ where: { status: "GRADUATED" } })) === 0) {
    const houses = await prisma.house.findMany()
    const sets: [number, string][] = [
      [2025, "SSS 3A"],
      [2025, "SSS 3B"],
      [2024, "SSS 3A"],
      [2024, "SSS 3C"],
    ]
    let n = 0
    for (const [year, leftClass] of sets) {
      for (let i = 0; i < 4; i++) {
        n++
        await prisma.student.create({
          data: {
            admissionNo: `GCI/${year - 6}/${String(900 + n).padStart(4, "0")}`,
            firstName: FIRST[(n * 5) % FIRST.length],
            lastName: LAST[(n * 7) % LAST.length],
            status: "GRADUATED",
            leftOn: new Date(Date.UTC(year, 6, 23)),
            leftClass,
            admittedOn: new Date(Date.UTC(year - 6, 8, 14)),
            houseId: houses[n % houses.length].id,
            isBoarder: n % 3 !== 0,
          },
        })
      }
    }
    console.log(`✔ Demo alumni: ${n} graduates in the classes of 2024 and 2025`)
  }

  if ((await prisma.homework.count()) === 0) {
    const teacher = await prisma.user.findUniqueOrThrow({ where: { email: "teacher@gci.demo" }, include: { staff: true } })
    const offerings = await prisma.classSubject.findMany({ where: { teacherId: teacher.staff!.id }, include: { subject: true }, take: 3 })
    const day = (offset: number) =>
      new Date(new Date(`${new Date(Date.now() + 3_600_000).toISOString().slice(0, 10)}T00:00:00Z`).getTime() + offset * 86_400_000)
    const tasks = [
      ["Revision exercise", "Answer questions 1 to 10 on page 54 of the textbook. Show all working.", 2],
      ["Short essay", "Write one page on what you learnt this week. Neat handwriting, please.", 4],
      ["Reading", "Read the next chapter and list five new words with their meanings.", -2],
    ] as const
    await prisma.homework.createMany({
      data: offerings.flatMap((o, i) =>
        tasks.map(([title, details, due]) => ({
          classSubjectId: o.id,
          title: `${o.subject.name}: ${title}`,
          details,
          dueOn: day(due + i),
          setById: teacher.id,
        }))
      ),
    })
    console.log("✔ Demo homework")
  }

  if ((await prisma.conductRecord.count()) === 0) {
    const term = await prisma.term.findFirst({ where: { isCurrent: true } })
    const [teacher, master] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { email: "teacher@gci.demo" } }),
      prisma.user.findUniqueOrThrow({ where: { email: "housemaster@gci.demo" } }),
    ])
    const pupils = await prisma.student.findMany({ where: { status: "ACTIVE" }, orderBy: { admissionNo: "asc" }, take: 14 })
    const notes: ["MERIT" | "INCIDENT", string, number, string, string | null][] = [
      ["MERIT", "Academic excellence", 3, "Top score in the mathematics test.", null],
      ["MERIT", "Leadership", 2, "Organised the class clean-up without being asked.", null],
      ["MERIT", "Sports", 3, "Won the 400m at the inter-house trials.", null],
      ["INCIDENT", "Lateness", 1, "Late to morning assembly.", "Verbal warning"],
      ["MERIT", "Kindness and service", 2, "Helped a new JSS 1 student find their way around.", null],
      ["INCIDENT", "Uniform", 1, "No tie at inspection.", "Verbal warning"],
      ["INCIDENT", "Out of bounds", 3, "In the dormitory during prep.", "Detention"],
    ]
    await prisma.conductRecord.createMany({
      data: pupils.map((p, i) => {
        const [kind, category, points, description, sanction] = notes[i % notes.length]
        return {
          studentId: p.id,
          termId: term?.id,
          kind,
          category,
          points: kind === "MERIT" ? points : -points,
          description,
          sanction,
          recordedById: i % 2 ? master.id : teacher.id,
        }
      }),
    })
    console.log("✔ Demo conduct records")
  }

  if ((await prisma.application.count()) === 0) {
    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000)
    const apps: [
      string,
      string,
      "MALE" | "FEMALE",
      string,
      "SUBMITTED" | "SHORTLISTED" | "EXAM_TAKEN" | "ADMITTED" | "WAITLISTED",
      number | null,
    ][] = [
      ["Toluwalase", "Adebanjo", "MALE", "08031110001", "SUBMITTED", null],
      ["Ifeoluwa", "Ogunyemi", "FEMALE", "08031110002", "SUBMITTED", null],
      ["Chidera", "Nnaji", "FEMALE", "08031110003", "SHORTLISTED", null],
      ["Babajide", "Ojo", "MALE", "08031110004", "EXAM_TAKEN", 71],
      ["Oluwaseyi", "Akintola", "MALE", "08031110005", "ADMITTED", 84],
      ["Zainab", "Bello", "FEMALE", "08031110006", "WAITLISTED", 58],
    ]
    await prisma.application.createMany({
      data: apps.map(([firstName, lastName, gender, parentPhone, status, score], i) => ({
        number: docNumber("APP"),
        firstName,
        lastName,
        gender,
        dateOfBirth: new Date(Date.UTC(2015, i, 10 + i)),
        level: "JSS1" as const,
        currentSchool: "Ibadan Model Primary School",
        boarder: i % 2 === 0,
        parentName: `Mr ${lastName}`,
        parentPhone,
        status,
        score,
        examAt: status === "SUBMITTED" ? null : day(status === "SHORTLISTED" ? 12 : -5),
        examVenue: status === "SUBMITTED" ? null : "School hall, Government College Ibadan",
        createdAt: day(-20 + i),
      })),
    })
    console.log("✔ Demo admission applications")
  }

  if ((await prisma.expense.count()) === 0) {
    const term = await prisma.term.findFirst({ where: { isCurrent: true } })
    const [bursar, principal, master, nurse] = await Promise.all(
      ["bursar@gci.demo", "principal@gci.demo", "housemaster@gci.demo", "nurse@gci.demo"].map((email) =>
        prisma.user.findUniqueOrThrow({ where: { email } })
      )
    )
    const day = (offset: number) =>
      new Date(new Date(`${new Date(Date.now() + 3_600_000).toISOString().slice(0, 10)}T00:00:00Z`).getTime() + offset * 86_400_000)
    const rows: [string, string, string, number, "REQUESTED" | "APPROVED" | "PAID" | "REJECTED", string][] = [
      ["Feeding", "Foodstuff for the dining hall, week 1", "Bodija Market Suppliers", 1_250_000, "PAID", bursar.id],
      ["Utilities (power, water, diesel)", "Diesel for the generator, 400 litres", "Total Energies, Apata", 480_000, "PAID", bursar.id],
      ["Repairs and maintenance", "Fix leaking roof in Swanston dormitory", "Adewale Roofing", 220_000, "APPROVED", master.id],
      ["Hostel supplies", "Six mattresses for Grier House", "Vitafoam Ibadan", 180_000, "REQUESTED", master.id],
      ["Medical supplies", "Restock sick bay: antimalarials, paracetamol, dressings", "HealthPlus Pharmacy", 95_000, "REQUESTED", nurse.id],
      ["Events and sports", "Inter-house sports trophies and medals", "Trophy House Lagos", 150_000, "REJECTED", master.id],
      ["Cleaning and sanitation", "Detergents and disinfectant", "Shoprite Ibadan", 32_000, "PAID", bursar.id],
    ]
    await prisma.expense.createMany({
      data: rows.map(([category, description, payee, naira, status, requestedById], i) => ({
        number: docNumber("EXP"),
        category,
        description,
        payee,
        amountKobo: naira * 100,
        status,
        termId: term?.id,
        requestedById,
        approvedById: status === "REQUESTED" ? null : principal.id,
        decisionNote: status === "REJECTED" ? "Use last year's trophies; buy medals only." : null,
        paidById: status === "PAID" ? bursar.id : null,
        paidOn: status === "PAID" ? day(-i - 1) : null,
        method: status === "PAID" ? "Bank transfer" : null,
        createdAt: day(-i - 2),
      })),
    })
    console.log("✔ Demo spending")
  }

  if ((await prisma.lessonNote.count()) === 0) {
    const term = await prisma.term.findFirst({ where: { isCurrent: true } })
    const teacherLogin = await prisma.user.findUnique({ where: { email: "teacher@gci.demo" }, include: { staff: true } })
    const principal = await prisma.user.findUnique({ where: { email: "principal@gci.demo" } })
    if (term?.startsOn && principal) {
      const thisWeek = Math.min(Math.max(Math.floor((Date.now() - term.startsOn.getTime()) / (7 * 86_400_000)) + 1, 1), 14)
      // The demo teacher's subjects first, then a spread of others, so the review page has a realistic mix.
      const offerings = await prisma.classSubject.findMany({
        where: { teacherId: { not: null } },
        include: { subject: true, teacher: true },
        orderBy: [{ classArm: { level: "asc" } }, { classArm: { arm: "asc" } }],
        take: 60,
      })
      const mine = offerings.filter((o) => o.teacherId === teacherLogin?.staff?.id)
      const rest = offerings.filter((o) => o.teacherId !== teacherLogin?.staff?.id).slice(0, 40)
      const teacherUsers = new Map((await prisma.staff.findMany({ select: { id: true, userId: true } })).map((t) => [t.id, t.userId]))
      const rows = []
      for (const [i, o] of [...mine, ...rest].entries()) {
        const author = teacherUsers.get(o.teacherId!)!
        for (let week = Math.max(1, thisWeek - 2); week <= thisWeek; week++) {
          const current = week === thisWeek
          // Current week: about a third approved, a third waiting, one in eight returned, the rest not written.
          const pick = (i * 7 + week) % 8
          if (current && pick >= 6) continue
          const status = !current || pick < 2 ? "APPROVED" : pick === 5 ? "RETURNED" : "SUBMITTED"
          if (current && i < mine.length && i === 0) continue // leave one for the demo teacher to write
          rows.push({
            classSubjectId: o.id,
            termId: term.id,
            week,
            topic: `${o.subject.name}: topic ${week}`,
            objectives: `By the end of the week, students should be able to explain and apply the main ideas of ${o.subject.name.toLowerCase()} topic ${week}.`,
            content: `Introduction and revision of last week's work.\nMain points of the topic, with two worked examples on the board.\nSummary and notes for students to copy.`,
            activities: "Class work in pairs; three students present their answers.",
            assessment: "Five short questions at the end of the last lesson.",
            status: status as "APPROVED" | "RETURNED" | "SUBMITTED",
            authorId: author,
            reviewerId: status === "SUBMITTED" ? null : principal.id,
            reviewNote: status === "RETURNED" ? "Add worked examples suited to the class and an evaluation exercise." : null,
            reviewedAt: status === "SUBMITTED" ? null : new Date(),
          })
        }
      }
      await prisma.lessonNote.createMany({ data: rows, skipDuplicates: true })
      console.log(`✔ Demo lesson notes (${rows.length})`)
    }
  }

  if ((await prisma.attendance.count()) === 0) {
    const first = await prisma.term.findFirst({ where: { name: "FIRST", session: { isCurrent: true } } })
    const marker = await prisma.user.findUnique({ where: { email: "teacher@gci.demo" } })
    if (first?.endsOn) {
      const students = await prisma.student.findMany({ where: { status: "ACTIVE" }, select: { id: true } })
      // The last six weeks of first term, weekdays only.
      const schoolDays: Date[] = []
      for (let t = first.endsOn.getTime(); schoolDays.length < 30; t -= 86_400_000) {
        const d = new Date(t)
        if (d.getUTCDay() >= 1 && d.getUTCDay() <= 5) schoolDays.push(d)
      }
      const rows = students.flatMap((student) => {
        const habit = random() < 0.12 ? 0.75 : 0.97 // a few students miss school often
        return schoolDays.map((date) => {
          const roll = random()
          const status = roll < habit ? (random() < 0.06 ? "LATE" : "PRESENT") : random() < 0.25 ? "EXCUSED" : "ABSENT"
          return {
            studentId: student.id,
            termId: first.id,
            date,
            status: status as "PRESENT" | "LATE" | "ABSENT" | "EXCUSED",
            markedById: marker?.id,
          }
        })
      })
      await prisma.attendance.createMany({ data: rows, skipDuplicates: true })
      console.log(`✔ Demo registers: ${schoolDays.length} first-term days for ${students.length} students`)
    }
  }
}

async function main() {
  await seedBase()
  if (process.env.SEED_DEMO_DATA === "true") {
    await seedDemo()
    await seedDemoExtras()
  }
}

main()
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
