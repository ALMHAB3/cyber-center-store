"use client";

import { useEffect, useRef, useState } from "react";
import { ImageUploader } from "@/components/admin/image-uploader";
import { Field } from "@/components/ui/form";

export function EntityImageInput({
  name,
  label,
  folder,
  defaultValue,
  hint,
}: {
  name: string;
  label: string;
  folder: "brands" | "categories";
  defaultValue?: string | null;
  hint: string;
}) {
  const [path, setPath] = useState(defaultValue ?? "");
  const hiddenInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setPath(defaultValue ?? "");
  }, [defaultValue]);

  useEffect(() => {
    const form = hiddenInput.current?.form;
    if (!form) return;
    const reset = () => setPath(defaultValue ?? "");
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [defaultValue]);

  return (
    <div className="sm:col-span-2">
      <Field label={label} hint={hint}>
        <ImageUploader
          folder={folder}
          multiple={false}
          value={path ? [path] : []}
          onChange={(paths) => setPath(paths[0] ?? "")}
        />
        <input ref={hiddenInput} type="hidden" name={name} value={path} readOnly />
      </Field>
    </div>
  );
}
