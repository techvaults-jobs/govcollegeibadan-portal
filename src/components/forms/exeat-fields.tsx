import { Input, Textarea } from "@/components/ui/input"
import { Field } from "@/components/ui/label"

/** The fields an exeat needs, shared by the parents' request and the staff form. */
export function ExeatFields() {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Leaves" htmlFor="leaveAt">
          <Input id="leaveAt" name="leaveAt" type="datetime-local" required />
        </Field>
        <Field label="Back by" htmlFor="returnBy">
          <Input id="returnBy" name="returnBy" type="datetime-local" required />
        </Field>
      </div>
      <Field label="Reason" htmlFor="reason">
        <Textarea id="reason" name="reason" rows={2} maxLength={300} placeholder="Hospital appointment, family wedding…" required />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Collected by" htmlFor="collectorName">
          <Input id="collectorName" name="collectorName" placeholder="Full name" required maxLength={80} />
        </Field>
        <Field label="Collector's phone" htmlFor="collectorPhone">
          <Input id="collectorPhone" name="collectorPhone" inputMode="tel" maxLength={20} />
        </Field>
      </div>
    </>
  )
}
