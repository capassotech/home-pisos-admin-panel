import { useState } from "react";
import { NumericFormat, type NumericFormatProps } from "react-number-format";
import { Input } from "@/components/ui/input";

interface CurrencyInputProps
  extends Omit<
    NumericFormatProps,
    "value" | "onValueChange" | "customInput" | "thousandSeparator" | "decimalSeparator"
  > {
  value: number | "";
  onValueChange: (value: number | "") => void;
  decimalScale?: number;
}

/**
 * Los decimales fijos ("0,00") se aplican solo al salir del campo.
 * Mientras se escribe quedan libres: en el celular el cursor queda al final
 * y con los decimales completos el campo no aceptaba más números.
 */
export function CurrencyInput({
  value,
  onValueChange,
  decimalScale = 2,
  onFocus,
  onBlur,
  ...props
}: CurrencyInputProps) {
  const [editing, setEditing] = useState(false);

  return (
    <NumericFormat
      value={editing && value === 0 ? "" : value}
      customInput={Input}
      thousandSeparator="."
      decimalSeparator=","
      allowedDecimalSeparators={[",", "."]}
      decimalScale={decimalScale}
      fixedDecimalScale={!editing}
      allowNegative={false}
      inputMode="decimal"
      onFocus={(e) => {
        setEditing(true);
        const target = e.target;
        setTimeout(() => target.select(), 0);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setEditing(false);
        onBlur?.(e);
      }}
      onValueChange={(values) => {
        onValueChange(values.floatValue ?? "");
      }}
      {...props}
    />
  );
}
