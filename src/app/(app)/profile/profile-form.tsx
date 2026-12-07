/* eslint-disable @next/next/no-img-element -- Google avatar URLs vary; no need for the image optimizer here */
"use client";

import { Check, LoaderCircle } from "lucide-react";
import { useActionState, useState } from "react";

import { type ProfileFormState, saveProfile } from "@/lib/trips/actions";
import { CURRENCIES, PACES, type TravelerProfile } from "@/lib/trips/types";

const paceCopy: Record<(typeof PACES)[number], string> = {
  relaxed: "About 3 stops a day",
  balanced: "4 to 5 stops, some downtime",
  packed: "See as much as possible",
};

/** Every profile field, in form order, with what filling it in is good for. */
const FIELDS: { name: keyof TravelerProfile; label: string; why: string }[] = [
  { name: "pace", label: "Pace", why: "how full a day is" },
  { name: "dayStart", label: "Day starts", why: "the first stop" },
  { name: "dayEnd", label: "Day ends", why: "the last stop" },
  { name: "transport", label: "Transport", why: "how you get between stops" },
  { name: "avoid", label: "Avoid", why: "what to leave out" },
  { name: "notes", label: "Anything else", why: "your own rules" },
  { name: "homeCurrency", label: "Home currency", why: "converted totals" },
  { name: "homeAirport", label: "Home airport", why: "flights in budgets" },
  { name: "passport", label: "Passport country", why: "visa and entry fees" },
  {
    name: "cardFeePercent",
    label: "Card fee abroad",
    why: "card fees in budgets",
  },
  { name: "dailyBudget", label: "Daily budget", why: "price level of stops" },
  { name: "interests", label: "Interests", why: "what goes in the plan" },
  { name: "food", label: "Food", why: "where you eat" },
];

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
  const [state, action, pending] = useActionState<ProfileFormState, FormData>(
    saveProfile,
    {},
  );
  const [empty, setEmpty] = useState(
    () =>
      new Set(FIELDS.filter((f) => !profile[f.name].trim()).map((f) => f.name)),
  );
  const [dirty, setDirty] = useState(false);
  const missing = FIELDS.filter((f) => empty.has(f.name));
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
        FIELDS.filter((f) => !String(data.get(f.name) ?? "").trim()).map(
          (f) => f.name,
        ),
      ),
    );
    setDirty(true);
  };

  return (
    <form action={action} onInput={onInput} onSubmit={() => setDirty(false)}>
      <header className="page-header">
        <div className="min-w-0">
          <h1 className="page-title">Traveler profile</h1>
          <p className="page-subtitle">
            The planner reads this before planning or changing any trip.
            Anything a specific trip says overrides it.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {state.saved && !pending && !dirty && (
            <span
              className="flex items-center gap-1.5 text-sm font-medium text-success"
              role="status"
            >
              <Check className="size-4" aria-hidden /> Saved
            </span>
          )}
          <button type="submit" disabled={pending} className="btn btn-primary">
            {pending && (
              <LoaderCircle className="size-4 animate-spin" aria-hidden />
            )}
            Save profile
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
          aria-label="About your profile"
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
                {filled} of {FIELDS.length} filled
              </span>
              <span className="text-fg-muted tabular-nums">
                {Math.round((filled / FIELDS.length) * 100)}%
              </span>
            </p>
            <div
              role="meter"
              aria-label="Profile filled in"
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
              <p className="mb-1 text-xs text-fg-subtle">Still missing</p>
              <ul className="-mx-2">
                {missing.map((field) => (
                  <li key={field.name}>
                    <label
                      htmlFor={field.name}
                      className="list-row flex cursor-pointer items-baseline justify-between gap-3 rounded-md px-2 py-1.5 text-sm"
                    >
                      <span className="font-semibold">{field.label}</span>
                      <span className="truncate text-xs text-fg-muted">
                        {field.why}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="flex items-center gap-1.5 text-sm font-medium text-success">
              <Check className="size-4" aria-hidden /> Everything is filled in
            </p>
          )}
        </aside>
        <div className="grid min-w-0 gap-4">
          <Section
            title="How you travel"
            description="How full a day should feel, and when it starts and ends."
          >
            <div
              role="radiogroup"
              aria-label="Pace"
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
                  <span className="capitalize">{pace}</span>
                  <span className="text-xs font-medium opacity-65">
                    {paceCopy[pace]}
                  </span>
                </label>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Day starts" htmlFor="dayStart">
                <input
                  id="dayStart"
                  name="dayStart"
                  type="time"
                  defaultValue={profile.dayStart}
                  className="input tabular-nums"
                />
              </Field>
              <Field label="Day ends" htmlFor="dayEnd">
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
          <Section title="Getting around">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Transport" htmlFor="transport">
                <input
                  id="transport"
                  name="transport"
                  defaultValue={profile.transport}
                  placeholder="Walk up to 30 min; transit otherwise"
                  className="input"
                />
              </Field>
              <Field label="Avoid" htmlFor="avoid">
                <input
                  id="avoid"
                  name="avoid"
                  defaultValue={profile.avoid}
                  placeholder="Long queues, peak-hour crowds"
                  className="input"
                />
              </Field>
            </div>
            <Field label="Anything else" htmlFor="notes">
              <textarea
                id="notes"
                name="notes"
                rows={3}
                defaultValue={profile.notes}
                placeholder="I like one unscheduled afternoon on longer trips."
                className="input resize-y"
              />
            </Field>
          </Section>
          <Section
            title="Money"
            description="Used for trip budgets: totals, flights, entry fees and card fees."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Home currency" htmlFor="homeCurrency">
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
                <p className="hint">Budgets are also shown in this.</p>
              </Field>
              <Field label="Home airport" htmlFor="homeAirport">
                <input
                  id="homeAirport"
                  name="homeAirport"
                  defaultValue={profile.homeAirport}
                  placeholder="HND"
                  className="input"
                />
                <p className="hint">
                  Where flights in trip budgets start from.
                </p>
              </Field>
              <Field label="Passport country" htmlFor="passport">
                <input
                  id="passport"
                  name="passport"
                  defaultValue={profile.passport}
                  placeholder="e.g. Canada"
                  maxLength={60}
                  className="input"
                />
                <p className="hint">For visa and entry fees in trip budgets.</p>
              </Field>
              <Field label="Card fee abroad (%)" htmlFor="cardFeePercent">
                <input
                  id="cardFeePercent"
                  name="cardFeePercent"
                  inputMode="decimal"
                  defaultValue={profile.cardFeePercent}
                  placeholder="e.g. 2.5, or 0 for none"
                  className="input tabular-nums"
                />
                <p className="hint">
                  What your card charges on spending in other currencies.
                </p>
              </Field>
            </div>
            <Field label="Daily budget" htmlFor="dailyBudget">
              <input
                id="dailyBudget"
                name="dailyBudget"
                defaultValue={profile.dailyBudget}
                placeholder="Mid-range; happy to splurge on one great dinner per trip"
                className="input"
              />
            </Field>
          </Section>
          <Section title="Taste">
            <Field label="Interests" htmlFor="interests">
              <textarea
                id="interests"
                name="interests"
                rows={3}
                defaultValue={profile.interests}
                placeholder="Architecture, specialty coffee, neighborhood walks, contemporary art, hiking with a view"
                className="input resize-y"
              />
            </Field>
            <Field label="Food" htmlFor="food">
              <textarea
                id="food"
                name="food"
                rows={2}
                defaultValue={profile.food}
                placeholder="No shellfish. Love noodles and izakayas. Prefer places locals go over famous spots."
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
