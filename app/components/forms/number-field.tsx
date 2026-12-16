import { useStore } from "@tanstack/react-form"
import { useState } from "react"
import { Field, FieldDescription, FieldError, FieldLabel } from "~/components/ui/field"
import { Input } from "~/components/ui/input"
import { useFieldContext } from "~/hooks/use-app-form-context"

type NumberFieldProps = {
  className?: string
  label?: React.ReactNode
  description?: React.ReactNode
  hight_modifier?: string
  disabled?: boolean
  decimals?: number
  allowEmpty?: boolean
} & Pick<React.ComponentProps<typeof Input>, "placeholder">

export function NumberField({
  className,
  label,
  description,
  hight_modifier,
  disabled,
  decimals = 0,
  allowEmpty = false,
  ...props
}: NumberFieldProps) {
  const field = useFieldContext<number>()
  const errors = useStore(field.store, (state) => state.meta.errors)

  const [draft, setDraft] = useState<string | null>(null)
  const parse = (text: string) => (allowEmpty && text === "" ? Number.NaN : Number(text))
  const { value } = field.state
  const formatted = Number.isNaN(value) ? "" : value.toFixed(decimals)

  return (
    <Field className={className}>
      {label && <FieldLabel>{label}</FieldLabel>}
      <Input
        {...props}
        className={`disabled:bg-gray-200 ${hight_modifier}`}
        type="number"
        name={field.name}
        disabled={disabled}
        value={draft !== null && Object.is(parse(draft), value) ? draft : formatted}
        onBlur={() => {
          setDraft(null)
          field.handleBlur()
        }}
        onChange={(e) => {
          setDraft(e.target.value)
          field.handleChange(parse(e.target.value))
        }}
      />
      {description && <FieldDescription>{description}</FieldDescription>}
      {errors.length > 0 && <FieldError>{errors[0].message}</FieldError>}
    </Field>
  )
}
