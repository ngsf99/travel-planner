/* eslint-disable @next/next/no-img-element -- Google avatar URLs vary; no need for the image optimizer here */
"use client";

import { Check, LoaderCircle } from "lucide-react";
import { useActionState, useState } from "react";

import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { type ProfileFormState, saveProfile } from "@/lib/trips/actions";
import { CURRENCIES, PACES, PROFILE_FIELDS, type TravelerProfile } from "@/lib/trips/types";

/** Every profile field, in form order. */
const FIELDS = PROFILE_FIELDS;

type User = { name: string; email: string; image?: string | null };

/**
 * The whole profile on one screen, always editable: a side card with who you are, how much of
 * the profile is filled and what's still missing (each a label, so clicking it focuses the
 * field), then the sections as cards. The count follows what's typed, before saving.
 */
export function ProfileForm({
  profile,
  user,
}: {
  profile: TravelerProfile;
  user: User;
}) {
  const { t } = useT();
  const p = t.profile;
  const label = (name: keyof TravelerProfile) => p.fields[name].label;
  const [state, action, pending] = useActionState<ProfileFormState, FormData>(
    saveProfile,
    {},
  );
  const [empty, setEmpty] = useState(
    () =>
      new Set(FIELDS.filter((name) => !profile[name].trim())),
  );
  const [dirty, setDirty] = useState(false);
  const missing = FIELDS.filter((name) => empty.has(name));
  const filled = FIELDS.length - missing.length;
  const initials = user.name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const onInput = (event: React.FormEvent<HTMLFormElement>) => {
    const data = new FormData(event.currentTarget);
    setEmpty(
      new Set(
        FIELDS.filter((name) => !String(data.get(name) ?? "").trim()),
      ),
    );
    setDirty(true);
  };

  return (
    <form action={action} onInput={onInput} onSubmit={() => setDirty(false)}>
      <header className="page-header">
        <div className="min-w-0">
          <h1 className="page-title">{p.title}</h1>
          <p className="page-subtitle">{p.lead}</p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {state.saved && !pending && !dirty && (
            <span
              className="flex items-center gap-1.5 text-sm font-medium text-success"
              role="status"
            >
              <Check className="size-4" aria-hidden /> {p.saved}
            </span>
          )}
          <button type="submit" disabled={pending} className="btn btn-primary">
            {pending && (
              <LoaderCircle className="size-4 animate-spin" aria-hidden />
            )}
            {p.save}
          </button>
        </div>
      </header>

      {state.error && (
        <p
          role="alert"
          className="mb-4 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger"
        >
          {state.error}
        </p>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <aside
          className="card space-y-4 p-5 lg:sticky lg:top-6"
          aria-label={p.about}
        >
          <div className="flex items-center gap-3">
            {user.image ? (
              <img
                src={user.image}
                alt=""
                referrerPolicy="no-referrer"
                className="size-12 rounded-full bg-surface-muted"
              />
            ) : (
              <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent-soft text-md font-bold text-accent-soft-fg">
                {initials}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-md font-bold">{user.name}</p>
              <p className="truncate text-xs text-fg-subtle">{user.email}</p>
            </div>
          </div>

          <div>
            <p className="flex items-baseline justify-between gap-2 text-sm">
              <span className="font-semibold tabular-nums">
                {fmt(p.filled, { filled, total: FIELDS.length })}
              </span>
              <span className="text-fg-muted tabular-nums">
                {Math.round((filled / FIELDS.length) * 100)}%
              </span>
            </p>
            <div
              role="meter"
              aria-label={p.meter}
              aria-valuemin={0}
              aria-valuemax={FIELDS.length}
              aria-valuenow={filled}
              className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-muted"
            >
              <div
                className="h-full rounded-full grad-fresh transition-[width]"
                style={{ width: `${(filled / FIELDS.length) * 100}%` }}
              />
            </div>
          </div>

          {missing.length > 0 ? (
            <div>
              <p className="mb-1 text-xs text-fg-subtle">{p.missing}</p>
              <ul className="-mx-2">
                {missing.map((name) => (
                  <li key={name}>
                    <label
                      htmlFor={name}
                      className="list-row flex cursor-pointer items-baseline justify-between gap-3 rounded-md px-2 py-1.5 text-sm"
                    >
                      <span className="font-semibold">{label(name)}</span>
                      <span className="truncate text-xs text-fg-muted">
                        {p.fields[name].why}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="flex items-center gap-1.5 text-sm font-medium text-success">
              <Check className="size-4" aria-hidden /> {p.complete}
            </p>
          )}

          <LanguageField />
        </aside>
        <div className="grid min-w-0 gap-4">
          <Section
            title={p.travel}
            description={p.travelLead}
          >
            <div
              role="radiogroup"
              aria-label={label("pace")}
              className="grid gap-1 rounded-lg bg-surface-muted p-1 sm:grid-cols-3"
            >
              {PACES.map((pace) => (
                <label
                  key={pace}
                  className="segmented-item w-full whitespace-normal"
                >
                  <input
                    type="radio"
                    name="pace"
                    value={pace}
                    defaultChecked={profile.pace === pace}
                    className="sr-only"
                  />
                  <span>{p.pace[pace].name}</span>
                  <span className="text-xs font-medium opacity-65">
                    {p.pace[pace].note}
                  </span>
                </label>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={label("dayStart")} htmlFor="dayStart">
                <input
                  id="dayStart"
                  name="dayStart"
                  type="time"
                  defaultValue={profile.dayStart}
                  className="input tabular-nums"
                />
              </Field>
              <Field label={label("dayEnd")} htmlFor="dayEnd">
                <input
                  id="dayEnd"
                  name="dayEnd"
                  type="time"
                  defaultValue={profile.dayEnd}
                  className="input tabular-nums"
                />
              </Field>
            </div>
          </Section>
          <Section title={p.gettingAround}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={label("transport")} htmlFor="transport">
                <input
                  id="transport"
                  name="transport"
                  defaultValue={profile.transport}
                  placeholder={p.placeholders.transport}
                  className="input"
                />
              </Field>
              <Field label={label("avoid")} htmlFor="avoid">
                <input
                  id="avoid"
                  name="avoid"
                  defaultValue={profile.avoid}
                  placeholder={p.placeholders.avoid}
                  className="input"
                />
              </Field>
            </div>
            <Field label={label("notes")} htmlFor="notes">
              <textarea
                id="notes"
                name="notes"
                rows={3}
                defaultValue={profile.notes}
                placeholder={p.placeholders.notes}
                className="input resize-y"
              />
            </Field>
          </Section>
          <Section
            title={p.money}
            description={p.moneyLead}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={label("homeCurrency")} htmlFor="homeCurrency">
                <select
                  id="homeCurrency"
                  name="homeCurrency"
                  defaultValue={profile.homeCurrency}
                  className="input"
                >
                  {CURRENCIES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
                <p className="hint">{p.hints.homeCurrency}</p>
              </Field>
              <Field label={label("homeAirport")} htmlFor="homeAirport">
                <input
                  id="homeAirport"
                  name="homeAirport"
                  defaultValue={profile.homeAirport}
                  placeholder={p.placeholders.homeAirport}
                  className="input"
                />
                <p className="hint">{p.hints.homeAirport}</p>
              </Field>
              <Field label={label("passport")} htmlFor="passport">
                <input
                  id="passport"
                  name="passport"
                  defaultValue={profile.passport}
                  placeholder={p.placeholders.passport}
                  maxLength={60}
                  className="input"
                />
                <p className="hint">{p.hints.passport}</p>
              </Field>
              <Field label={p.cardFeeLabel} htmlFor="cardFeePercent">
                <input
                  id="cardFeePercent"
                  name="cardFeePercent"
                  inputMode="decimal"
                  defaultValue={profile.cardFeePercent}
                  placeholder={p.placeholders.cardFeePercent}
                  className="input tabular-nums"
                />
                <p className="hint">{p.hints.cardFeePercent}</p>
              </Field>
            </div>
            <Field label={label("dailyBudget")} htmlFor="dailyBudget">
              <input
                id="dailyBudget"
                name="dailyBudget"
                defaultValue={profile.dailyBudget}
                placeholder={p.placeholders.dailyBudget}
                className="input"
              />
            </Field>
          </Section>
          <Section title={p.taste}>
            <Field label={label("interests")} htmlFor="interests">
              <textarea
                id="interests"
                name="interests"
                rows={3}
                defaultValue={profile.interests}
                placeholder={p.placeholders.interests}
                className="input resize-y"
              />
            </Field>
            <Field label={label("food")} htmlFor="food">
              <textarea
                id="food"
                name="food"
                rows={2}
                defaultValue={profile.food}
                placeholder={p.placeholders.food}
                className="input resize-y"
              />
            </Field>
          </Section>
        </div>
      </div>
    </form>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <fieldset className="card min-w-0 space-y-4 p-5">
      <legend className="sr-only">{title}</legend>
      <div aria-hidden>
        <h2 className="section-title">{title}</h2>
        {description && (
          <p className="mt-0.5 text-sm text-fg-muted">{description}</p>
        )}
      </div>
      {children}
    </fieldset>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={htmlFor} className="label">
        {label}
      </label>
      {children}
    </div>
  );
}

/** The app's language. Saved on its own when changed (a cookie, then the page reloads in it). */
function LanguageField() {
  const { t } = useT();
  return (
    <div className="space-y-1.5">
      <label htmlFor="language" className="label">
        {t.language.label}
      </label>
      <LanguageSwitcher variant="field" />
      <p className="hint">{t.language.hint}</p>
    </div>
  );
}
