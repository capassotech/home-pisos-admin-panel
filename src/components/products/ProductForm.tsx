import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ref as dbRef, onValue } from "firebase/database";
import { ref as storageRef, uploadBytes, getDownloadURL } from "firebase/storage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CurrencyInput } from "@/components/ui/currency-input";
import { database, storage } from "@/firebase";

interface ProductFormProps {
  product?: any;
  onSave: (productData: any) => void | Promise<void>;
  onCancel: () => void;
  title?: string;
  submitLabel?: string;
}

const NUMERIC_FIELDS = new Set(["Price", "M2PerBox", "UnitsPerBox"]);

const EMPTY_FORM = {
  Name: "",
  Description: "",
  Price: "" as number | "",
  PriceType: "",
  M2PerBox: "" as number | "",
  UnitsPerBox: "" as number | "",
  IdCategory: "",
  IsFeatured: false,
  Size: "",
  ImageUrls: [] as string[],
  RequiresQuote: false,
};

/**
 * Convierte precio/cantidad a número finito para persistencia y consumo por pasarelas (p. ej. Mercado Pago).
 * Los inputs HTML devuelven string; Firebase puede tener datos legados como string.
 * Mercado Pago rechaza la preferencia si `unit_price` no es estrictamente Number, por eso forzamos coerción acá.
 */
function parsePriceToNumber(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (raw == null || raw === "") return 0;
  const n = Number.parseFloat(String(raw).trim().replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

/** Devuelve string vacío sólo cuando no hay valor; en otro caso, Number puro */
function parseOptionalNumber(raw: unknown): number | "" {
  if (raw == null || raw === "") return "";
  const n = parsePriceToNumber(raw);
  return n;
}

function normalizeM2PerBoxForForm(raw: unknown): number | "" {
  return parseOptionalNumber(raw);
}

/** Coincide con los <option value> del select; tolera camelCase y variantes en Firebase */
function normalizePriceTypeForForm(raw: unknown): string {
  if (raw == null || raw === "") return "";
  const s = String(raw).trim();
  const lower = s.toLowerCase().replace(/\s+/g, " ");
  if (lower === "por unidad" || lower === "unidad") return "por unidad";
  if (
    lower === "por m2" ||
    lower === "por m²" ||
    (lower.includes("por") && (lower.includes("m2") || lower.includes("m²")))
  ) {
    return "por m²";
  }
  return s === "por unidad" || s === "por m²" ? s : "";
}

function buildFormState(product?: any) {
  if (!product) return { ...EMPTY_FORM };
  const rawType = product.PriceType ?? product.priceType;
  const rawM2 = product.M2PerBox ?? product.m2PerBox;
  return {
    ...EMPTY_FORM,
    ...product,
    Price: parsePriceToNumber(product.Price ?? product.price),
    PriceType: normalizePriceTypeForForm(rawType),
    M2PerBox: normalizeM2PerBoxForForm(rawM2),
    UnitsPerBox: parseOptionalNumber(product.UnitsPerBox ?? product.unitsPerBox),
  };
}

const ProductForm = ({
  product,
  onSave,
  onCancel,
  title,
  submitLabel = "Guardar producto",
}: ProductFormProps) => {
  const [categories, setCategories] = useState<any[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [formData, setFormData] = useState(() => buildFormState(product));

  useEffect(() => {
    const categoriesRef = dbRef(database, "Category");
    const unsubscribe = onValue(
      categoriesRef,
      (snapshot) => {
        const data = snapshot.val();
        if (data && typeof data === "object") {
          const categoryList = Object.keys(data)
            .map((key) => ({
              IdCategory: key,
              ...data[key],
            }))
            .sort((a, b) => (a.Name || "").localeCompare(b.Name || "", "es", { sensitivity: "base" }));
          setCategories(categoryList);
        } else {
          setCategories([]);
        }
      },
      (error) => {
        console.error("Error al cargar categorías:", error);
        setCategories([]);
      }
    );

    return () => {
      if (typeof unsubscribe === "function") {
        unsubscribe();
      }
    };
  }, []);

  const assignableCategories = useMemo(() => {
    const parentCategoryIds = new Set(
      categories
        .map((category) => category.ParentCategoryId)
        .filter(Boolean)
    );

    return categories.filter((category) => !parentCategoryIds.has(category.IdCategory));
  }, [categories]);

  const handleChange = (e: any) => {
    const { name, value } = e.target;
    if (NUMERIC_FIELDS.has(name)) {
      setFormData((prev: any) => ({
        ...prev,
        [name]: parseOptionalNumber(value),
      }));
      return;
    }
    setFormData((prev: any) => ({ ...prev, [name]: value }));
  };

  const handleImageUpload = async (e: any) => {
    const files: any[] = Array.from(e.target.files).filter((file: any) =>
      file.type.startsWith("image/")
    );
    const uploadedUrls: string[] = [];

    for (const file of files) {
      const uniqueFileName = `${Date.now()}-${product?.Name || "producto"}`;
      const storageReference = storageRef(storage, `products/${uniqueFileName}`);
      await uploadBytes(storageReference, file);
      const downloadUrl = await getDownloadURL(storageReference);
      uploadedUrls.push(downloadUrl);
    }

    setFormData((prev: any) => ({
      ...prev,
      ImageUrls: [...(prev.ImageUrls || []), ...uploadedUrls],
    }));

    return uploadedUrls;
  };

  const handleSubmit = async (e: any) => {
    e.preventDefault();

    setIsUploading(true);

    let finalData = { ...formData };

    // Limpiar campo que no corresponde al tipo de precio
    if (finalData.PriceType === "por unidad") {
      finalData.M2PerBox = "";
    } else if (finalData.PriceType === "por m²") {
      finalData.UnitsPerBox = "";
    }

    const normalizedPrice = parsePriceToNumber(finalData.Price);
    const normalizedM2 = parseOptionalNumber(finalData.M2PerBox);

    if (!Number.isFinite(normalizedPrice) || normalizedPrice <= 0) {
      setIsUploading(false);
      alert("El precio debe ser un número mayor a 0.");
      return;
    }

    const normalizedUnits = parseOptionalNumber(finalData.UnitsPerBox);

    const payload = {
      ...finalData,
      Price: normalizedPrice,
      M2PerBox: normalizedM2 === "" ? null : (normalizedM2 as number),
      UnitsPerBox: normalizedUnits === "" ? null : (normalizedUnits as number),
    };

    await onSave(payload);
    setIsUploading(false);

  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.2 }}
      className="bg-card rounded-lg shadow-lg border overflow-hidden"
    >
      <div className="p-4 sm:p-6">
        <h3 className="text-lg font-medium mb-4">
          {title || (product ? "Editar producto" : "Agregar nuevo producto")}
        </h3>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="IdCategory">Categoría</Label>
            {assignableCategories.length > 0 ? (
              <select
                id="IdCategory"
                name="IdCategory"
                value={formData.IdCategory}
                onChange={handleChange}
                className="flex h-11 md:h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-base md:text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                required
              >
                <option value="">Selecciona una categoría</option>
                {assignableCategories.map((category) => (
                  <option key={category.IdCategory} value={category.IdCategory}>
                    {category.Name}
                  </option>
                ))}
              </select>
            ) : (
              <p>No hay categorías disponibles.</p>
            )}
          </div>
          <div>
            <Label htmlFor="Name">Nombre</Label>
            <Input
              id="Name"
              name="Name"
              type="text"
              placeholder="Nombre del producto"
              value={formData.Name}
              onChange={handleChange}
              required
            />
          </div>
          <div>
            <Label htmlFor="Description">Descripción</Label>
            <Input
              id="Description"
              name="Description"
              type="text"
              placeholder="Descripción del producto"
              value={formData.Description}
              onChange={handleChange}
            />
          </div>
          <div>
            <Label htmlFor="Price">Precio</Label>
            <CurrencyInput
              id="Price"
              name="Price"
              placeholder="Ej: 1.500,00"
              value={formData.Price}
              onValueChange={(val) =>
                setFormData((prev: any) => ({ ...prev, Price: val }))
              }
              required
            />
          </div>
          <div>
            <Label htmlFor="Size">Tamaño</Label>
            <Input
              id="Size"
              name="Size"
              type="text"
              placeholder="Tamaño del producto"
              value={formData.Size}
              onChange={handleChange}
            />
          </div>
          <div>
            <Label htmlFor="PriceType">Tipo de precio</Label>
            <select
              id="PriceType"
              name="PriceType"
              value={formData.PriceType}
              onChange={handleChange}
              className="flex h-11 md:h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-base md:text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              required
            >
              <option value="">Selecciona un tipo de precio</option>
              <option value="por unidad">Precio por unidad</option>
              <option value="por m²">Precio por metro cuadrado (m²)</option>
            </select>
          </div>
          {formData.PriceType === "por m²" && (
            <div>
              <Label htmlFor="M2PerBox">m² por caja (opcional)</Label>
              <Input
                id="M2PerBox"
                name="M2PerBox"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                placeholder="Ej: 2.19"
                value={formData.M2PerBox || ""}
                onChange={handleChange}
              />
              {formData.M2PerBox > 0 && formData.Price > 0 && (
                <p className="text-sm text-muted-foreground mt-1">
                  Precio por caja:{" "}
                  <span className="font-semibold text-foreground">
                    ${(formData.Price * formData.M2PerBox).toLocaleString("es-AR", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                  </span>
                </p>
              )}
            </div>
          )}

          {formData.PriceType === "por unidad" && (
            <div>
              <Label htmlFor="UnitsPerBox">Unidades por caja (opcional)</Label>
              <Input
                id="UnitsPerBox"
                name="UnitsPerBox"
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                placeholder="Ej: 6"
                value={formData.UnitsPerBox || ""}
                onChange={handleChange}
              />
              {formData.UnitsPerBox > 0 && formData.Price > 0 && (
                <p className="text-sm text-muted-foreground mt-1">
                  Precio por caja:{" "}
                  <span className="font-semibold text-foreground">
                    ${(formData.Price * formData.UnitsPerBox).toLocaleString("es-AR", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                  </span>
                </p>
              )}
            </div>
          )}
          <div>
            <Label htmlFor="images">Imágenes</Label>
            {/* Miniaturas de imágenes existentes */}
            {formData.ImageUrls && formData.ImageUrls.length > 0 && (
              <div className="grid grid-cols-3 gap-3 mb-3 sm:flex sm:flex-wrap">
                {formData.ImageUrls.map((url: string, index: number) => (
                  <div key={index} className="relative aspect-square w-full sm:h-20 sm:w-20">
                    <img
                      src={url}
                      alt={`Imagen ${index + 1}`}
                      className="w-full h-full object-cover rounded-md border"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setFormData((prev: any) => ({
                          ...prev,
                          ImageUrls: prev.ImageUrls.filter((_: string, i: number) => i !== index),
                        }))
                      }
                      aria-label="Quitar imagen"
                      className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full w-7 h-7 sm:w-5 sm:h-5 flex items-center justify-center text-xs shadow hover:bg-red-600"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
            <Input
              id="images"
              type="file"
              multiple
              accept="image/*"
              onChange={(e: any) => {
                if (e.target.files.length > 0) {
                  handleImageUpload(e);
                }
              }}
              className="w-full"
            />
          </div>
          <div className="pt-4">
            <label className="flex cursor-pointer items-center justify-between gap-3 p-4 rounded-lg border border-amber-200 bg-amber-50">
              <span className="block">
                <span className="block font-medium text-sm">Requiere consulta previa</span>
                <span className="block text-xs text-muted-foreground mt-0.5">
                  El cliente no podrá comprarlo por la tienda. Se mostrará un botón de WhatsApp para coordinar la entrega.
                </span>
              </span>
              <input
                type="checkbox"
                checked={formData.RequiresQuote || false}
                onChange={(e) =>
                  setFormData((prev: any) => ({ ...prev, RequiresQuote: e.target.checked }))
                }
                className="w-6 h-6 sm:w-5 sm:h-5 cursor-pointer shrink-0"
              />
            </label>
          </div>
          <div className="flex flex-col-reverse gap-2 pt-4 sm:flex-row sm:justify-end [&>button]:h-12 sm:[&>button]:h-10">
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isUploading}>
              {isUploading ? "Guardando..." : submitLabel}
            </Button>
          </div>
        </form>
      </div>
    </motion.div>
  );
};

export default ProductForm;
