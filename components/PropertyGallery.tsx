"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { useTranslation } from "./LanguageProvider";

export default function PropertyGallery({ photos, label }: { photos: string[]; label: string }) {
  const t = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState(0);
  const change = (offset: number) => setSelected(index => (index + offset + photos.length) % photos.length);

  if (!photos.length) return null;
  return (
    <section aria-label={t("Galeria de fotos")}>
      <div className="grid grid-cols-2 gap-2 overflow-hidden rounded-2xl sm:grid-cols-4">
        {photos.map((url, index) => (
          <button key={url} type="button" aria-label={`${t("Ampliar foto")} ${index + 1}`}
            onClick={() => { setSelected(index); dialog.current?.showModal(); }}
            className={`relative aspect-square cursor-zoom-in focus-visible:z-10 ${index === 0 ? "col-span-2 row-span-2" : ""}`}>
            <Image src={url} unoptimized alt="" fill sizes="(max-width: 640px) 50vw, 25vw"
              className="object-cover" />
          </button>
        ))}
      </div>
      <dialog ref={dialog} aria-label={t("Galeria de fotos")}
        onKeyDown={event => {
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            change(event.key === "ArrowLeft" ? -1 : 1);
          }
        }}
        className="m-auto w-[min(94vw,64rem)] max-w-none rounded-2xl bg-ink p-3 text-white backdrop:bg-black/80">
        <div className="mb-2 flex justify-end">
          <button type="button" onClick={() => dialog.current?.close()} className="min-h-11 px-4 underline">
            {t("Fechar galeria")}
          </button>
        </div>
        <div className="relative h-[min(64dvh,42rem)]">
          <Image src={photos[selected]} unoptimized alt={label} fill sizes="94vw" className="object-contain" />
        </div>
        {photos.length > 1 && (
          <div className="mt-2 flex items-center justify-between gap-2">
            <button className="min-h-11 px-2 underline" type="button" onClick={() => change(-1)}>{t("Foto anterior")}</button>
            <span aria-live="polite">{selected + 1} / {photos.length}</span>
            <button className="min-h-11 px-2 underline" type="button" onClick={() => change(1)}>{t("Próxima foto")}</button>
          </div>
        )}
      </dialog>
    </section>
  );
}
