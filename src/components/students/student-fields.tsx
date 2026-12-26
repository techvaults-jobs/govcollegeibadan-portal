import type { ClassArm, House, Student } from "@prisma/client"
import { Input, Select, Textarea } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Combobox } from "@/components/ui/combobox"

/** The student fields shared by the admission form and the edit form. */
export function StudentFields({ classes, houses, student }: { classes: ClassArm[]; houses: House[]; student?: Student }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="Surname" htmlFor="lastName">
        <Input id="lastName" name="lastName" defaultValue={student?.lastName} required />
      </Field>
      <Field label="First name" htmlFor="firstName">
        <Input id="firstName" name="firstName" defaultValue={student?.firstName} required />
      </Field>
      <Field label="Other names" htmlFor="otherNames">
        <Input id="otherNames" name="otherNames" defaultValue={student?.otherNames ?? ""} />
      </Field>
      <Field label="Class" htmlFor="classArmId">
        <Combobox
          id="classArmId"
          name="classArmId"
          defaultValue={student?.classArmId ?? ""}
          required
          placeholder="Type a class, e.g. JSS 1A"
          options={classes.map((c) => ({ value: c.id, label: c.name }))}
        />
      </Field>
      <Field label="House" htmlFor="houseId">
        <Combobox
          id="houseId"
          name="houseId"
          defaultValue={student?.houseId ?? ""}
          emptyLabel="Not yet assigned"
          options={houses.map((h) => ({ value: h.id, label: h.name }))}
        />
      </Field>
      <Field label="Gender" htmlFor="gender">
        <Select id="gender" name="gender" defaultValue={student?.gender ?? "MALE"}>
          <option value="MALE">Male</option>
          <option value="FEMALE">Female</option>
        </Select>
      </Field>
      <Field label="Date of birth" htmlFor="dateOfBirth">
        <Input id="dateOfBirth" name="dateOfBirth" type="date" defaultValue={student?.dateOfBirth?.toISOString().slice(0, 10)} />
      </Field>
      <Field label="State of origin" htmlFor="stateOfOrigin">
        <Input id="stateOfOrigin" name="stateOfOrigin" defaultValue={student?.stateOfOrigin ?? ""} />
      </Field>
      <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium">
        <input type="checkbox" name="isBoarder" defaultChecked={student?.isBoarder ?? true} className="h-4 w-4 accent-maroon" /> Boarder
      </label>
      {student ? (
        <>
          <Field label="Blood group" htmlFor="bloodGroup">
            <Input id="bloodGroup" name="bloodGroup" defaultValue={student.bloodGroup ?? ""} />
          </Field>
          <Field label="Status" htmlFor="status">
            <Select id="status" name="status" defaultValue={student.status}>
              {["ACTIVE", "SUSPENDED", "WITHDRAWN", "GRADUATED"].map((s) => (
                <option key={s} value={s}>
                  {s.toLowerCase()}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Medical notes" htmlFor="medicalNotes" className="sm:col-span-2 lg:col-span-3">
            <Textarea
              id="medicalNotes"
              name="medicalNotes"
              defaultValue={student.medicalNotes ?? ""}
              placeholder="Allergies, conditions, medication"
            />
          </Field>
        </>
      ) : null}
    </div>
  )
}
