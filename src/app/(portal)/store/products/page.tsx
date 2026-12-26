import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { labelize, naira } from "@/lib/utils"
import { CLASS_LEVELS, levelLabel, productCategoryOptions } from "@/lib/options"
import { createProduct, updateProduct } from "@/app/actions/store"
import { Plus } from "lucide-react"
import { JumpButton } from "@/components/layout/jump-button"
import { PageHeader } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input, Select } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table"

export const metadata: Metadata = { title: "Store Products" }

export default async function ProductsPage() {
  await requireCapability("store.manage")
  const products = await prisma.product.findMany({ orderBy: [{ isActive: "desc" }, { category: "asc" }, { name: "asc" }] })
  return (
    <div className="space-y-6">
      <PageHeader
        title="Store Products"
        description="What parents can order. Change a price, add stock received, or take an item off sale."
        actions={
          <JumpButton target="new-product">
            <Plus /> New product
          </JumpButton>
        }
      />
      <div className="grid gap-6 2xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <Table>
            <THead>
              <TR>
                <TH>Product</TH>
                <TH>Category</TH>
                <TH className="text-right">Stock</TH>
                <TH>Price · add stock · on sale</TH>
              </TR>
            </THead>
            <TBody>
              {products.map((p) => (
                <TR key={p.id} className={p.isActive ? "" : "opacity-60"}>
                  <TD>
                    <p className="font-medium">{p.name}</p>
                    <p className="font-mono text-xs text-muted-foreground">
                      {p.sku}
                      {p.sizes.length ? ` · ${p.sizes.join("/")}` : ""}
                      {p.levels.length ? ` · ${p.levels.map(levelLabel).join(", ")}` : ""}
                    </p>
                  </TD>
                  <TD>
                    <Badge variant="muted">{labelize(p.category)}</Badge>
                  </TD>
                  <TD className={`text-right font-semibold ${p.stock <= 5 ? "text-destructive" : ""}`}>{p.stock}</TD>
                  <TD>
                    <ActionForm action={updateProduct} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="id" value={p.id} />
                      <Input
                        name="price"
                        defaultValue={p.priceKobo / 100}
                        className="h-8 w-24"
                        aria-label="Price"
                        title={naira(p.priceKobo)}
                      />
                      <Input name="addStock" type="number" placeholder="+0" className="h-8 w-20" aria-label="Stock to add" />
                      <input type="checkbox" name="isActive" defaultChecked={p.isActive} className="accent-maroon" aria-label="On sale" />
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
        <Card id="new-product" className="scroll-mt-24 transition-shadow h-fit">
          <CardHeader>
            <CardTitle>New product</CardTitle>
          </CardHeader>
          <CardContent>
            <ActionForm action={createProduct} resetOnSuccess className="flex flex-col gap-3">
              <Field label="Name" htmlFor="name">
                <Input id="name" name="name" required />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Code (SKU)" htmlFor="sku">
                  <Input id="sku" name="sku" placeholder="UNI-SOCKS" required />
                </Field>
                <Field label="Category" htmlFor="category">
                  <Select id="category" name="category">
                    {productCategoryOptions.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Price (₦)" htmlFor="price">
                  <Input id="price" name="price" inputMode="decimal" required />
                </Field>
                <Field label="Opening stock" htmlFor="stock">
                  <Input id="stock" name="stock" type="number" min={0} defaultValue={0} />
                </Field>
              </div>
              <Field label="Sizes" htmlFor="sizes" hint="Comma separated, e.g. S, M, L. Leave empty if not sized.">
                <Input id="sizes" name="sizes" />
              </Field>
              <fieldset>
                <legend className="text-sm font-medium">Only for classes (optional)</legend>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {CLASS_LEVELS.map((l) => (
                    <label key={l} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="levels" value={l} className="accent-maroon" /> {levelLabel(l)}
                    </label>
                  ))}
                </div>
              </fieldset>
              <SubmitButton>Add product</SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
