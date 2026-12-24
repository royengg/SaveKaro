import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Banknote, Image as ImageIcon, Link as LinkIcon, Loader2, Plus, Tag, type LucideIcon } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCategories, useCreateDeal } from "@/hooks/useDeals";
import { useAuthStore } from "@/store/authStore";
import { useFilterStore } from "@/store/filterStore";
import { getRegionMeta } from "@/lib/regions";
import { toast } from "sonner";
import { PageShell } from "@/components/layout/PageShell";
import { Field, IconTile, PageHeader, type Accent } from "@/components/layout/page-kit";
import type { ReactNode } from "react";

function FormPanel({ icon, accent, title, children }: { icon: LucideIcon; accent: Accent; title: string; children: ReactNode }) {
  return (
    <section className="page-panel p-5 md:p-6">
      <h2 className="mb-5 flex items-center gap-3 text-base font-semibold tracking-[-0.015em]">
        <IconTile icon={icon} accent={accent} size="sm" />
        {title}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function isHttpUrl(value: string) {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

export default function SubmitDeal() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuthStore();
  const { region } = useFilterStore();
  const { data: categories, isLoading: categoriesLoading } = useCategories();
  const createDeal = useCreateDeal();

  const [formData, setFormData] = useState({
    title: "",
    description: "",
    originalPrice: "",
    dealPrice: "",
    productUrl: "",
    imageUrl: "",
    store: "",
    categoryId: "",
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  const validateForm = () => {
    const newErrors: Record<string, string> = {};

    if (!formData.title || formData.title.length < 5) {
      newErrors.title = "Title must be at least 5 characters";
    }
    if (formData.title.length > 200) {
      newErrors.title = "Title must be less than 200 characters";
    }
    if (!formData.productUrl) {
      newErrors.productUrl = "Product URL is required";
    } else {
      try {
        if (!["http:", "https:"].includes(new URL(formData.productUrl).protocol)) throw new Error("Unsupported URL");
      } catch {
        newErrors.productUrl = "Please enter a valid URL";
      }
    }
    if (formData.imageUrl) {
      try {
        if (!["http:", "https:"].includes(new URL(formData.imageUrl).protocol)) throw new Error("Unsupported URL");
      } catch {
        newErrors.imageUrl = "Please enter a valid image URL";
      }
    }
    for (const field of ["originalPrice", "dealPrice"] as const) {
      if (formData[field] && (!Number.isFinite(Number(formData[field])) || Number(formData[field]) < 0)) {
        newErrors[field] = "Enter a price of zero or more";
      }
    }
    if (!formData.categoryId) {
      newErrors.categoryId = "Please select a category";
    }

    setErrors(newErrors);
    const firstInvalid = ["title", "originalPrice", "dealPrice", "productUrl", "imageUrl", "categoryId"].find((field) => newErrors[field]);
    if (firstInvalid) requestAnimationFrame(() => document.getElementById(firstInvalid)?.focus());
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!isAuthenticated) {
      toast.error("Please sign in to submit deals");
      return;
    }

    if (!validateForm()) {
      toast.error("Please fix the errors in the form");
      return;
    }

    try {
      await createDeal.mutateAsync({
        title: formData.title,
        description: formData.description || undefined,
        originalPrice: formData.originalPrice
          ? parseFloat(formData.originalPrice)
          : undefined,
        dealPrice: formData.dealPrice
          ? parseFloat(formData.dealPrice)
          : undefined,
        productUrl: formData.productUrl,
        imageUrl: formData.imageUrl || undefined,
        store: formData.store || undefined,
        categoryId: formData.categoryId,
        region,
      });

      toast.success("Deal submitted successfully!");
      navigate("/");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to submit deal",
      );
    }
  };

  const handleChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: "" }));
    }
  };

  const regionMeta = getRegionMeta(region);
  const priceCurrencySymbol = regionMeta.currencySymbol;
  const [brokenImage, setBrokenImage] = useState("");
  const original = Number(formData.originalPrice);
  const price = Number(formData.dealPrice);
  const discount = price > 0 && original > price ? Math.round((1 - price / original) * 100) : null;
  const previewImage =
    isHttpUrl(formData.imageUrl) && brokenImage !== formData.imageUrl ? formData.imageUrl : null;
  const categoryName = categories?.find((category) => category.id === formData.categoryId)?.name;
  const formatPrice = (value: number) =>
    `${priceCurrencySymbol}${value.toLocaleString(regionMeta.locale)}`;

  const textField = (field: keyof typeof formData) => ({
    id: field,
    value: formData[field],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      handleChange(field, event.target.value),
    "aria-invalid": Boolean(errors[field]),
    "aria-describedby": errors[field] ? `${field}-error` : undefined,
    className: "page-field",
  });

  return (
    <PageShell>
      <PageHeader icon={Plus} accent="liked" title="Submit a Deal" meta={`Posting to ${regionMeta.label}`} />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_272px]">
        <form noValidate onSubmit={handleSubmit} className="space-y-4">
          <FormPanel icon={Tag} accent="trending" title="About the deal">
            <Field id="title" label="Deal title *" hint={`${formData.title.length}/200`} error={errors.title} className="sm:col-span-2">
              <input {...textField("title")} placeholder="e.g. Sony Headphones - 40% Off" />
            </Field>
            <Field id="categoryId" label="Category *" error={errors.categoryId}>
              <Select value={formData.categoryId} onValueChange={(value) => handleChange("categoryId", value)}>
                <SelectTrigger
                  id="categoryId"
                  aria-invalid={Boolean(errors.categoryId)}
                  aria-describedby={errors.categoryId ? "categoryId-error" : undefined}
                  className="page-field h-11! w-full bg-background! rounded-xl px-3.5 text-base shadow-none md:text-sm"
                >
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  {categoriesLoading ? (
                    <SelectItem value="loading" disabled>Loading...</SelectItem>
                  ) : (
                    categories?.map((category) => (
                      <SelectItem key={category.id} value={category.id} className="min-h-9 rounded-lg">
                        {category.name}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </Field>
            <Field id="store" label="Store">
              <input {...textField("store")} placeholder="e.g. Amazon, Myntra" />
            </Field>
            <Field id="description" label="Description" className="sm:col-span-2">
              <textarea {...textField("description")} rows={4} placeholder="Coupon codes, sizes, seller notes" />
            </Field>
          </FormPanel>

          <FormPanel icon={Banknote} accent="drops" title="Pricing">
            <Field id="originalPrice" label="Original price" error={errors.originalPrice}>
              <div className="page-money">
                <span aria-hidden="true">{priceCurrencySymbol}</span>
                <input {...textField("originalPrice")} type="number" inputMode="decimal" step="0.01" min="0" placeholder={regionMeta.originalPricePlaceholder} />
              </div>
            </Field>
            <Field id="dealPrice" label="Deal price" error={errors.dealPrice}>
              <div className="page-money">
                <span aria-hidden="true">{priceCurrencySymbol}</span>
                <input {...textField("dealPrice")} type="number" inputMode="decimal" step="0.01" min="0" placeholder={regionMeta.dealPricePlaceholder} />
              </div>
            </Field>
          </FormPanel>

          <FormPanel icon={LinkIcon} accent="today" title="Links">
            <Field id="productUrl" label="Product URL *" error={errors.productUrl} className="sm:col-span-2">
              <input {...textField("productUrl")} type="url" placeholder="https://amazon.in/dp/..." />
            </Field>
            <Field id="imageUrl" label="Image URL" error={errors.imageUrl} className="sm:col-span-2">
              <input {...textField("imageUrl")} type="url" placeholder="https://example.com/image.jpg" />
            </Field>
          </FormPanel>

          <button type="submit" className="deal-action w-full sm:ml-auto sm:flex! sm:w-auto" disabled={createDeal.isPending}>
            {createDeal.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            {createDeal.isPending ? "Submitting..." : "Submit Deal"}
          </button>
        </form>

        {/* Decorative: repeats what the form already says. */}
        <aside className="page-panel sticky top-24 hidden overflow-hidden lg:block" aria-hidden="true">
          <div className="relative grid aspect-square place-items-center bg-secondary/60">
            {previewImage ? (
              <img src={previewImage} alt="" className="h-full w-full bg-white object-contain" onError={() => setBrokenImage(previewImage)} />
            ) : (
              <ImageIcon className="h-9 w-9 text-muted-foreground/45" strokeWidth={1.5} />
            )}
            {discount ? (
              <span className="page-chip absolute left-3 top-3 font-semibold" data-tint="green">{discount}% off</span>
            ) : null}
          </div>
          <div className="p-4">
            {formData.store || categoryName ? (
              <p className="mb-1 truncate text-xs text-muted-foreground">
                {[formData.store, categoryName].filter(Boolean).join(" · ")}
              </p>
            ) : null}
            {formData.title ? (
              <p className="line-clamp-2 break-words text-sm font-medium leading-snug">{formData.title}</p>
            ) : (
              <span className="block space-y-2">
                <span className="block h-3 w-full rounded-full bg-secondary" />
                <span className="block h-3 w-2/3 rounded-full bg-secondary" />
              </span>
            )}
            <p className="mt-3 flex min-h-7 items-baseline gap-2 tabular-nums">
              {price > 0 ? <span className="text-lg font-semibold tracking-[-0.02em]">{formatPrice(price)}</span> : null}
              {original > 0 && original > price ? (
                <span className="text-sm text-muted-foreground line-through">{formatPrice(original)}</span>
              ) : null}
            </p>
          </div>
        </aside>
      </div>
    </PageShell>
  );
}
