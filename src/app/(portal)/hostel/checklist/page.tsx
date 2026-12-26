import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { createChecklistItem, toggleChecklistItem } from "@/app/actions/hostel"
import { Plus } from "lucide-react"
import { JumpButton } from "@/components/layout/jump-button"
import { PageHeader } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table"

export const metadata: Metadata = { title: "Boarder's List" }

export default async function ChecklistItemsPage() {
  await requireCapability("hostel.manage")
  const items = await prisma.checklistItem.findMany({ orderBy: [{ isActive: "desc" }, { category: "asc" }, { sortOrder: "asc" }] })
  return (
    <div className="space-y-6">
      <PageHeader
        title="Boarder's List"
        description="What every boarder must bring at resumption. Parents see this list once the hostel fee is paid."
        actions={
          <JumpButton target="add-item">
            <Plus /> Add an item
          </JumpButton>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <Table>
            <THead>
              <TR>
                <TH>Item</TH>
                <TH>Category</TH>
                <TH className="text-right">Qty</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {items.map((item) => (
                <TR key={item.id} className={item.isActive ? "" : "opacity-50"}>
                  <TD>
                    <p className="font-medium">{item.name}</p>
                    {item.description ? <p className="text-xs text-muted-foreground">{item.description}</p> : null}
                  </TD>
                  <TD>
                    <Badge variant="muted">{item.category}</Badge>
                  </TD>
                  <TD className="text-right">{item.quantity}</TD>
                  <TD className="text-right">
                    <ActionForm action={toggleChecklistItem}>
                      <input type="hidden" name="id" value={item.id} />
                      <SubmitButton size="sm" variant="ghost" pendingText="…">
                        {item.isActive ? "Remove" : "Restore"}
                      </SubmitButton>
                    </ActionForm>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
        <Card id="add-item" className="scroll-mt-24 transition-shadow h-fit">
          <CardHeader>
            <CardTitle>Add an item</CardTitle>
          </CardHeader>
          <CardContent>
            <ActionForm action={createChecklistItem} resetOnSuccess className="flex flex-col gap-3">
              <Field label="Item" htmlFor="name">
                <Input id="name" name="name" required />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Quantity" htmlFor="quantity">
                  <Input id="quantity" name="quantity" type="number" min={1} defaultValue={1} />
                </Field>
                <Field label="Category" htmlFor="category">
                  <Input id="category" name="category" list="cats" defaultValue="General" />
                  <datalist id="cats">
                    {["Bedding", "Toiletries", "Kitchen", "Clothing", "Study", "General"].map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </Field>
              </div>
              <Field label="Note for parents" htmlFor="description">
                <Input id="description" name="description" placeholder="e.g. Labelled with the student's name" />
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="isRequired" defaultChecked className="accent-maroon" /> Required
              </label>
              <SubmitButton>Add to list</SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
