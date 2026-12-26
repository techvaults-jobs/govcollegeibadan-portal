"use client"

import { useRef, useState } from "react"
import { Camera, Trash2 } from "lucide-react"
import { savePhoto, removePhoto } from "@/app/actions/photos"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Avatar } from "@/components/ui/avatar"

const WIDTH = 360
const HEIGHT = 450 // passport shape, 4:5

/** Crops the middle of the picture to passport shape and shrinks it to a small JPEG, on the device. */
async function toPassportJpeg(file: File) {
  const image = await createImageBitmap(file)
  const scale = Math.max(WIDTH / image.width, HEIGHT / image.height)
  const w = WIDTH / scale
  const h = HEIGHT / scale
  const canvas = document.createElement("canvas")
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const context = canvas.getContext("2d")!
  context.drawImage(image, (image.width - w) / 2, (image.height - h) / 2, w, h, 0, 0, WIDTH, HEIGHT)
  image.close()
  return canvas.toDataURL("image/jpeg", 0.85)
}

type Props = { type: "student" | "staff"; ownerId: string; current: string | null; initials: string }

export function PhotoUpload({ type, ownerId, current, initials }: Props) {
  const [preview, setPreview] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  return (
    <div className="flex items-start gap-4">
      <Avatar src={preview ?? current} initials={initials} className="h-28 w-[5.6rem] text-2xl" />
      <div className="min-w-0 flex-1 space-y-2">
        <ActionForm action={savePhoto} onSuccess={() => setPreview(null)} className="flex flex-wrap gap-2">
          <input type="hidden" name="type" value={type} />
          <input type="hidden" name="ownerId" value={ownerId} />
          <input type="hidden" name="photo" value={preview ?? ""} />
          <input
            ref={input}
            type="file"
            accept="image/*"
            capture="user"
            className="sr-only"
            aria-label="Choose a photo"
            onChange={async (event) => {
              const file = event.target.files?.[0]
              event.target.value = ""
              if (!file) return
              setError(null)
              try {
                setPreview(await toPassportJpeg(file))
              } catch {
                setError("That picture could not be read. Try another photo.")
              }
            }}
          />
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-semibold hover:bg-muted"
          >
            <Camera className="h-4 w-4" /> {current || preview ? "Change photo" : "Add photo"}
          </button>
          {preview ? <SubmitButton size="sm">Save photo</SubmitButton> : null}
        </ActionForm>
        {preview ? <p className="text-xs text-muted-foreground">Check the face is centred, then save.</p> : null}
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
        {current && !preview ? (
          <ActionForm action={removePhoto} confirm="Remove this photo?">
            <input type="hidden" name="type" value={type} />
            <input type="hidden" name="ownerId" value={ownerId} />
            <button className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive">
              <Trash2 className="h-3.5 w-3.5" /> Remove photo
            </button>
          </ActionForm>
        ) : null}
      </div>
    </div>
  )
}
