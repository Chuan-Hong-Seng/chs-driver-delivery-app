"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useLang } from "@/components/lang";
import { money, r2 } from "@/lib/format";
import { photoSrc, readPhoto, serverPhotoSrc } from "@/lib/outbox";
import { PAYNOW, paynowPayload, qrSvg } from "@/lib/paynow";
import { useOnline, useWork } from "@/lib/use-work";

/** Camera / file button that returns a shrunk JPEG data URL. */
export function PhotoInput({
  label,
  value,
  onChange,
  camera = true,
}: {
  label: string;
  value: string | null;
  onChange: (dataUrl: string | null) => void;
  camera?: boolean;
}) {
  const { t } = useLang();
  return (
    <label
      className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed p-3 text-sm font-medium ${value ? "border-emerald-400 bg-emerald-50" : "border-stone-300 bg-stone-50"}`}
    >
      {value ? <img src={value} alt="" className="size-14 rounded-lg object-cover" /> : <span className="text-2xl">📷</span>}
      <span>{label}</span>
      <input
        type="file"
        accept="image/*"
        capture={camera ? "environment" : undefined}
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try {
            onChange(await readPhoto(f));
          } catch {
            alert(t("photoError"));
          }
        }}
      />
    </label>
  );
}

const noSubscribe = () => () => {};

/** A saved photo; tap to enlarge. */
export function Photo({ refId, className = "size-12 rounded-lg object-cover" }: { refId: string | null | undefined; className?: string }) {
  const [zoom, setZoom] = useState(false);
  // The phone's own copy when it has one (it may not be uploaded yet); the server's copy otherwise.
  const src = useSyncExternalStore(noSubscribe, () => photoSrc(refId), () => serverPhotoSrc(refId));
  if (!src) return null;
  return (
    <>
      <img src={src} alt="" className={`${className} cursor-zoom-in bg-stone-100`} onClick={() => setZoom(true)} />
      {zoom && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4" onClick={() => setZoom(false)}>
          <img src={src} alt="" className="max-h-full max-w-full rounded-lg" />
        </div>
      )}
    </>
  );
}

/** Finger signature; reports a PNG data URL after each stroke. */
export function SignaturePad({ onChange }: { onChange: (dataUrl: string | null) => void }) {
  const { t } = useLang();
  const ref = useRef<HTMLCanvasElement>(null);
  const [has, setHas] = useState(false);
  useEffect(() => {
    const cv = ref.current!;
    const r = cv.getBoundingClientRect();
    cv.width = r.width * 2;
    cv.height = r.height * 2;
    const ctx = cv.getContext("2d")!;
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#111";
    let drawing = false;
    const pt = (e: PointerEvent): [number, number] => {
      const b = cv.getBoundingClientRect();
      return [(e.clientX - b.left) * 2, (e.clientY - b.top) * 2];
    };
    const down = (e: PointerEvent) => {
      drawing = true;
      cv.setPointerCapture(e.pointerId);
      ctx.beginPath();
      ctx.moveTo(...pt(e));
    };
    const move = (e: PointerEvent) => {
      if (!drawing) return;
      ctx.lineTo(...pt(e));
      ctx.stroke();
    };
    const end = () => {
      if (!drawing) return;
      drawing = false;
      setHas(true);
      onChange(cv.toDataURL("image/png"));
    };
    cv.addEventListener("pointerdown", down);
    cv.addEventListener("pointermove", move);
    cv.addEventListener("pointerup", end);
    cv.addEventListener("pointercancel", end);
    return () => {
      cv.removeEventListener("pointerdown", down);
      cv.removeEventListener("pointermove", move);
      cv.removeEventListener("pointerup", end);
      cv.removeEventListener("pointercancel", end);
    };
  }, [onChange]);
  return (
    <div className="flex flex-col gap-1">
      <canvas ref={ref} className="h-40 w-full touch-none rounded-xl border-2 border-dashed border-stone-300 bg-white" />
      {has && (
        <button
          type="button"
          className="self-end text-sm font-semibold text-brand"
          onClick={() => {
            const cv = ref.current!;
            cv.getContext("2d")!.clearRect(0, 0, cv.width, cv.height);
            setHas(false);
            onChange(null);
          }}
        >
          {t("clear")}
        </button>
      )}
    </div>
  );
}

/** PayNow QR for the amount, with the invoice number as the payment reference. Works offline. */
export function PayNowQr({ amount, invNo }: { amount: number; invNo: string }) {
  const { t } = useLang();
  const a = r2(amount);
  const svg = useMemo(() => (a > 0 ? qrSvg(paynowPayload(a, invNo), 240) : ""), [a, invNo]);
  if (!(a > 0)) return <p className="hint">{t("enterAmount")}</p>;
  return (
    <div className="flex flex-col items-center gap-1 rounded-xl bg-white p-3 text-center ring-1 ring-stone-200">
      <div dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="text-2xl font-bold">{money(a)}</div>
      <div className="text-sm">
        {PAYNOW.name} · UEN {PAYNOW.uen}
      </div>
      <div className="text-sm">
        {t("pnRef")}: <b>{invNo}</b>
      </div>
      <div className="hint">{t("pnHint")}</div>
    </div>
  );
}

/** "Synced" / "3 to sync" / "Offline" chip for the top bar. */
export function SyncChip() {
  const { t } = useLang();
  const work = useWork();
  const online = useOnline();
  const n = work.outbox.length;
  const [cls, txt] = !online
    ? ["bg-stone-700", t("offline") + (n ? ` · ${n}` : "")]
    : n
      ? ["bg-amber-500", t("pendingSync", n)]
      : ["bg-emerald-600", t("synced")];
  return <span className={`rounded-full px-2 py-1 text-xs font-semibold text-white ${cls}`}>{txt}</span>;
}
