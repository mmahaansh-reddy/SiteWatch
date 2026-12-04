"use client";

import * as React from "react";
import { Camera, Copy, Plus, Sparkles, Trash2 } from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { Field, FormError } from "@/components/common/field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { deleteDiaryDraft, importDayPhotos, loadDayActivity, loadDayPhotos, saveDiary, uploadDiaryPhoto, useDiary } from "@/data/diary";
import { useData } from "@/data/store";
import {
  draftWorkSummary,
  totalHeadcount,
  validateDiary,
  WEATHER_LABELS,
  WEATHERS,
  type DiaryEntry,
  type LabourLine,
  type Weather,
} from "@/domain/diary";
import { TRADE_LABELS, TRADES, type Trade } from "@/domain/types";
import { addDays, formatDate, todayISO } from "@/lib/dates";

import { DiaryPhotos } from "./diary-photos";

interface FormState {
  date: string;
  weather: Weather;
  weatherNote: string;
  visitors: string;
  equipmentOnSite: string;
  workSummary: string;
  labour: LabourLine[];
}

function fromEntry(e: DiaryEntry | null, date: string): FormState {
  return e
    ? {
        date: e.date,
        weather: e.weather,
        weatherNote: e.weatherNote,
        visitors: e.visitors,
        equipmentOnSite: e.equipmentOnSite,
        workSummary: e.workSummary,
        labour: e.labour.map((l) => ({ ...l })),
      }
    : { date, weather: "sunny", weatherNote: "", visitors: "", equipmentOnSite: "", workSummary: "", labour: [] };
}

/** FR-10.1–10.3: one entry per project per day; draft → submit. */
export function DiaryDialog({
  open,
  onOpenChange,
  entry,
  date,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  entry: DiaryEntry | null;
  /** Date for a new entry (e.g. today, or a missing day being filled in). */
  date: string;
}) {
  const vendors = useData((s) => s.vendors);
  const entries = useDiary((s) => s.entries);
  const [form, setForm] = React.useState<FormState>(() => fromEntry(entry, date));
  const [savedId, setSavedId] = React.useState<string | null>(entry?.id ?? null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<"draft" | "submit" | "fill" | null>(null);
  const [info, setInfo] = React.useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setForm(fromEntry(entry, date));
      setSavedId(entry?.id ?? null);
      setErrors({});
      setFormError(null);
      setInfo(null);
    }
  }, [open, entry, date]);

  const today = todayISO();
  const submitted = entry?.status === "submitted";
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));
  const setLine = (i: number, patch: Partial<LabourLine>) =>
    setForm((f) => ({ ...f, labour: f.labour.map((l, n) => (n === i ? { ...l, ...patch } : l)) }));

  const previous = entries
    .filter((e) => e.date < form.date && e.labour.length > 0)
    .sort((a, b) => b.date.localeCompare(a.date))[0];

  async function fillFromUpdates() {
    setBusy("fill");
    setInfo(null);
    const [{ touched, remarks }, dayPhotos] = await Promise.all([loadDayActivity(form.date), loadDayPhotos(form.date)]);
    setBusy(null);
    const text = draftWorkSummary(touched, remarks, form.date);
    if (!text && dayPhotos.length === 0) {
      setInfo(`No activity updates, remarks or photos recorded on ${formatDate(form.date)} yet.`);
      return;
    }
    if (text) set("workSummary", form.workSummary.trim() ? `${form.workSummary.trim()}\n${text}` : text);
    const parts = [`${touched.length} activity update(s)`, `${remarks.length} remark(s)`];

    if (dayPhotos.length > 0) {
      // Photos belong to a saved entry: save the draft first if this is a new one.
      const id = savedId ?? (await save(false));
      if (!id) {
        setInfo(`Found ${dayPhotos.length} photo(s) — fix the highlighted fields, then press Fill again to add them.`);
        return;
      }
      setBusy("fill");
      const r = await importDayPhotos(id, dayPhotos);
      setBusy(null);
      if (!r.ok) {
        setInfo(`Added ${parts.join(" and ")}. Photos couldn't be added: ${r.error}`);
        return;
      }
      parts.push(r.skipped ? `${r.added} photo(s) (${r.skipped} already here)` : `${r.added} photo(s)`);
    }
    setInfo(`Added ${parts.join(", ")}. Edit as needed.`);
  }

  async function save(submit: boolean): Promise<string | null> {
    const v = validateDiary(form, { today, submitting: submit }) as Record<string, string>;
    setErrors(v);
    if (Object.keys(v).length > 0) {
      setFormError(Object.values(v)[0] ?? null);
      return null;
    }
    setBusy(submit ? "submit" : "draft");
    setFormError(null);
    const r = await saveDiary(savedId, form, submit);
    setBusy(null);
    if (!r.ok) {
      setFormError(r.error);
      return null;
    }
    setSavedId(r.id ?? savedId);
    return r.id ?? savedId;
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{entry ? `Site diary · ${formatDate(entry.date)}` : "New diary entry"}</DialogTitle>
          <DialogDescription>
            {submitted
              ? "Submitted. You can still correct details; the entry stays submitted."
              : "Weather, workforce, equipment, visitors and the work done today. Save a draft any time; submit at day end."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Date" htmlFor="d-date" error={errors.date}>
              <Input
                id="d-date"
                type="date"
                max={today}
                value={form.date}
                disabled={!!entry}
                onChange={(e) => set("date", e.target.value)}
              />
            </Field>
            <Field label="Weather" htmlFor="d-weather">
              <NativeSelect id="d-weather" value={form.weather} onChange={(e) => set("weather", e.target.value as Weather)}>
                {WEATHERS.map((w) => (
                  <option key={w} value={w}>
                    {WEATHER_LABELS[w]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Weather note" htmlFor="d-wnote">
              <Input id="d-wnote" value={form.weatherNote} onChange={(e) => set("weatherNote", e.target.value)} placeholder="e.g. Rain 2–4 pm, work stopped" />
            </Field>
          </div>

          <fieldset className="grid gap-2 rounded-md border p-3">
            <legend className="px-1 text-sm font-medium">
              Workforce on site <span className="text-muted-foreground font-normal">· {totalHeadcount(form.labour)} people</span>
            </legend>
            {form.labour.length === 0 ? <p className="text-muted-foreground text-sm">No workforce added yet.</p> : null}
            {form.labour.map((l, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_5rem_auto] items-center gap-2">
                <NativeSelect aria-label="Trade" value={l.trade} onChange={(e) => setLine(i, { trade: e.target.value as Trade })}>
                  {TRADES.map((t) => (
                    <option key={t} value={t}>
                      {TRADE_LABELS[t]}
                    </option>
                  ))}
                </NativeSelect>
                <NativeSelect aria-label="Vendor" value={l.vendorId ?? ""} onChange={(e) => setLine(i, { vendorId: e.target.value || null })}>
                  <option value="">Own / unspecified</option>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </NativeSelect>
                <Input
                  aria-label="Headcount"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={Number.isFinite(l.headcount) ? l.headcount : ""}
                  onChange={(e) => setLine(i, { headcount: e.target.value === "" ? 0 : Number(e.target.value) })}
                />
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label="Remove row"
                  onClick={() => setForm((f) => ({ ...f, labour: f.labour.filter((_, n) => n !== i) }))}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            {errors.labour ? <p className="text-destructive text-xs">{errors.labour}</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const used = new Set(form.labour.map((l) => l.trade));
                  const next = TRADES.find((t) => !used.has(t)) ?? "general";
                  setForm((f) => ({ ...f, labour: [...f.labour, { trade: next, vendorId: null, headcount: 0 }] }));
                }}
              >
                <Plus aria-hidden /> Add trade
              </Button>
              {previous ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => set("labour", previous.labour.map((l) => ({ trade: l.trade, vendorId: l.vendorId, headcount: l.headcount })))}
                >
                  <Copy aria-hidden /> Same as {formatDate(previous.date)}
                </Button>
              ) : null}
            </div>
          </fieldset>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Equipment on site" htmlFor="d-equip">
              <Textarea id="d-equip" rows={2} value={form.equipmentOnSite} onChange={(e) => set("equipmentOnSite", e.target.value)} placeholder="e.g. JCB 3DX, 2 concrete mixers, needle vibrator" />
            </Field>
            <Field label="Visitors" htmlFor="d-visitors">
              <Textarea id="d-visitors" rows={2} value={form.visitors} onChange={(e) => set("visitors", e.target.value)} placeholder="e.g. Structural consultant — column inspection" />
            </Field>
          </div>

          <Field label="Work executed" htmlFor="d-summary" error={errors.workSummary}>
            <Textarea id="d-summary" rows={6} value={form.workSummary} onChange={(e) => set("workSummary", e.target.value)} placeholder="What was done today, by whom, and any issues." />
          </Field>
          <div className="-mt-2 flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => void fillFromUpdates()} disabled={busy !== null}>
              <Sparkles aria-hidden /> {busy === "fill" ? "Collecting…" : "Fill from the day's updates"}
            </Button>
            {info ? <span className="text-muted-foreground text-xs">{info}</span> : null}
          </div>

          <div className="grid gap-2">
            <span className="text-sm font-medium">
              <Camera className="mr-1 inline size-4" aria-hidden /> Photos
            </span>
            <DiaryPhotos
              diaryId={savedId}
              canUpload
              ensureSaved={async () => savedId ?? (await save(false))}
              upload={uploadDiaryPhoto}
            />
          </div>

          <FormError message={formError} />
        </div>

        <DialogFooter className="gap-2">
          {savedId && !submitted ? (
            <Button
              variant="outline"
              className="text-destructive hover:text-destructive sm:mr-auto"
              disabled={busy !== null}
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 aria-hidden /> Delete draft
            </Button>
          ) : null}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {!submitted ? (
            <Button variant="outline" disabled={busy !== null} onClick={() => void save(false)}>
              {busy === "draft" ? "Saving…" : "Save draft"}
            </Button>
          ) : null}
          <Button
            disabled={busy !== null}
            onClick={() =>
              void save(true).then((id) => {
                if (id) onOpenChange(false);
              })
            }
          >
            {busy === "submit" ? "Submitting…" : submitted ? "Save changes" : "Submit diary"}
          </Button>
        </DialogFooter>
        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          title="Delete this draft?"
          description={`The ${formatDate(form.date)} diary draft, its workforce lines and its photos will be deleted. This can't be undone.`}
          confirmLabel="Delete"
          onConfirm={async () => {
            if (!savedId) return { ok: true };
            const r = await deleteDiaryDraft(savedId);
            if (r.ok) {
              setConfirmDelete(false);
              onOpenChange(false);
            }
            return r;
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

/** Yesterday, for "fill in yesterday" shortcuts. */
export const yesterday = () => addDays(todayISO(), -1);
