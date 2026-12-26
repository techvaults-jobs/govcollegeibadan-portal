import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { saveButteryItem } from "@/app/actions/buttery"
import { Plus } from "lucide-react"
import { JumpButton } from "@/components/layout/jump-button"
import { PageHeader } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table"

export const metadata: Metadata = { title: "Buttery Items" }

export default async function ButteryItemsPage() {
  await requireCapability("buttery.manage")
  const items = await prisma.butteryItem.findMany({ orderBy: [{ isActive: "desc" }, { category: "asc" }, { name: "asc" }] })
  return (
    <div className="space-y-6">
      <PageHeader
        title="Buttery Items"
        description="What the buttery sells, at what price, and how many are on the shelf."
        actions={
          <JumpButton target="new-item">
            <Plus /> New item
          </JumpButton>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <Table>
            <THead>
              <TR>
                <TH>Item</TH>
                <TH className="text-right">Stock</TH>
                <TH>Price · add stock · on sale</TH>
              </TR>
            </THead>
            <TBody>
              {items.map((i) => (
                <TR key={i.id} className={i.isActive ? "" : "opacity-60"}>
                  <TD>
                    <p className="font-medium">{i.name}</p>
                    <p className="text-xs text-muted-foreground">{i.category}</p>
                  </TD>
                  <TD className={`text-right font-semibold ${i.stock <= 10 ? "text-destructive" : ""}`}>{i.stock}</TD>
                  <TD>
                    <ActionForm action={saveButteryItem} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="id" value={i.id} />
                      <Input name="price" defaultValue={i.priceKobo / 100} className="h-8 w-24" aria-label="Price" />
                      <Input name="addStock" type="number" placeholder="+0" className="h-8 w-20" aria-label="Add stock" />
                      <input type="checkbox" name="isActive" defaultChecked={i.isActive} className="accent-maroon" aria-label="On sale" />
                      <SubmitButton size="sm" variant="outline" pendingText="…">
                        Save
                      </SubmitButton>
                    </ActionForm>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
        <Card id="new-item" className="scroll-mt-24 transition-shadow h-fit">
          <CardHeader>
            <CardTitle>New item</CardTitle>
          </CardHeader>
          <CardContent>
            <ActionForm action={saveButteryItem} resetOnSuccess className="flex flex-col gap-3">
              <Field label="Name" htmlFor="name">
                <Input id="name" name="name" required />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Price (₦)" htmlFor="price">
                  <Input id="price" name="price" inputMode="decimal" required />
                </Field>
                <Field label="Stock" htmlFor="addStock">
                  <Input id="addStock" name="addStock" type="number" min={0} defaultValue={0} />
                </Field>
              </div>
              <Field label="Category" htmlFor="category">
                <Input id="category" name="category" list="bcats" defaultValue="Snacks" />
                <datalist id="bcats">
                  {["Snacks", "Drinks", "Provisions", "Food", "Toiletries"].map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </Field>
              <SubmitButton>Add item</SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
