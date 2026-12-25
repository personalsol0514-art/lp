"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { trackGtagEvent } from "./analytics";

type ReserveStatus = "idle" | "submitting" | "success" | "error";
type Slot = {
  label: string;
  startIso: string;
  endIso: string;
  available: boolean;
};

type DayAvailability = {
  date: string;
  slots: Slot[];
};
type ReserveApiResponse = {
  success?: boolean;
  message?: string;
};

function formatDateKey(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatMonthDay(date: Date) {
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function formatWeekday(date: Date) {
  return ["日", "月", "火", "水", "木", "金", "土"][date.getDay()];
}

export function ReserveForm() {
  const [status, setStatus] = useState<ReserveStatus>("idle");
  const [message, setMessage] = useState("");
  const [weekOffset, setWeekOffset] = useState(0);
  const [dayAvailabilities, setDayAvailabilities] = useState<DayAvailability[]>([]);
  const [slotLoading, setSlotLoading] = useState(true);
  const [refreshSlots, setRefreshSlots] = useState(0);
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedSlotStart, setSelectedSlotStart] = useState("");
  const [selectedSlotEnd, setSelectedSlotEnd] = useState("");
  const [activeDateKey, setActiveDateKey] = useState("");
  const [contactError, setContactError] = useState("");
  const hasTrackedFormStartRef = useRef(false);
  const hasTrackedContactStartRef = useRef(false);
  const submissionInFlightRef = useRef(false);
  const selectedSlotStartRef = useRef("");

  const baseDate = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
  }, []);

  const weekDates = useMemo(() => {
    return Array.from({ length: 7 }, (_, index) => {
      const day = new Date(baseDate);
      day.setDate(baseDate.getDate() + weekOffset * 7 + index);
      return day;
    });
  }, [baseDate, weekOffset]);

  useEffect(() => {
    let cancelled = false;

    async function loadSlotsByWeek() {
      setSlotLoading(true);
      try {
        const responses = await Promise.all(
          weekDates.map(async (dateObj) => {
            const dateKey = formatDateKey(dateObj);
            const response = await fetch(
              `/api/availability?date=${encodeURIComponent(dateKey)}`,
            );
            const rawBody = await response.text();
            let data: {
              slots?: Slot[];
              message?: string;
            } | null = null;
            try {
              data = JSON.parse(rawBody) as {
                slots?: Slot[];
                message?: string;
              };
            } catch {
              data = null;
            }
            if (!response.ok) {
              throw new Error(data?.message ?? "空き時間の取得に失敗しました。");
            }
            if (!data) {
              throw new Error("空き時間の取得に失敗しました。");
            }
            return { date: dateKey, slots: data.slots ?? [] };
          }),
        );

        if (!cancelled) {
          setDayAvailabilities(responses);
          const stillValid = responses.some((day) =>
            day.slots.some(
              (slot) =>
                slot.startIso === selectedSlotStartRef.current && slot.available,
            ),
          );
          if (!stillValid) {
            selectedSlotStartRef.current = "";
            setSelectedDate("");
            setSelectedSlotStart("");
            setSelectedSlotEnd("");
          }
          // 表示中の日付を初期化：空きのある最初の日、なければ先頭日
          const firstWithOpen = responses.find((day) =>
            day.slots.some((slot) => slot.available),
          );
          setActiveDateKey(
            (firstWithOpen ?? responses[0])?.date ?? "",
          );
        }
      } catch (error) {
        if (!cancelled) {
          setDayAvailabilities([]);
          selectedSlotStartRef.current = "";
          setSelectedSlotStart("");
          setSelectedSlotEnd("");
          setMessage(
            error instanceof Error
              ? error.message
              : "空き時間の取得に失敗しました。",
          );
        }
      } finally {
        if (!cancelled) {
          setSlotLoading(false);
        }
      }
    }

    void loadSlotsByWeek();
    return () => {
      cancelled = true;
    };
  }, [weekDates, refreshSlots]);

  function clearSlot() {
    selectedSlotStartRef.current = "";
    setSelectedDate("");
    setSelectedSlotStart("");
    setSelectedSlotEnd("");
  }

  function changeWeek(delta: number) {
    clearSlot();
    setActiveDateKey("");
    setSlotLoading(true);
    setDayAvailabilities([]);
    setWeekOffset(prev => Math.max(0, prev + delta));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionInFlightRef.current) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    const payload = {
      name: String(formData.get("name") ?? ""),
      email: String(formData.get("email") ?? ""),
      phone: String(formData.get("phone") ?? ""),
      selectedDate: String(formData.get("selectedDate") ?? ""),
      slotStartIso: String(formData.get("slotStartIso") ?? ""),
      slotEndIso: String(formData.get("slotEndIso") ?? ""),
      note: String(formData.get("note") ?? ""),
    };

    if (slotLoading || !payload.slotStartIso || !payload.slotEndIso || !payload.selectedDate ||
      payload.selectedDate !== activeDateKey ||
      !dayAvailabilities.some(day => day.date === activeDateKey && day.slots.some(slot => slot.available && slot.startIso === payload.slotStartIso && slot.endIso === payload.slotEndIso))) {
      setStatus("error");
      setMessage("最初にご希望の日時をお選びください。");
      trackGtagEvent("submit_error", {
        event_category: "reservation",
        form_id: "reserve-form",
        error_type: "missing_slot",
      });
      document.getElementById("reservation-date")?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
      return;
    }

    if (!payload.phone.trim() && !payload.email.trim()) {
      setStatus("error");
      setMessage("");
      setContactError("電話番号またはメールアドレスのどちらか1つをご入力ください。");
      trackGtagEvent("submit_error", {
        event_category: "reservation",
        form_id: "reserve-form",
        error_type: "missing_contact",
      });
      document.getElementById("phone")?.focus();
      return;
    }

    submissionInFlightRef.current = true;
    setStatus("submitting");
    setMessage("");
    setContactError("");
    trackGtagEvent("submit_attempt", {
      event_category: "reservation",
      form_id: "reserve-form",
    });

    try {
      const response = await fetch("/api/reserve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const rawBody = await response.text();

      let data: ReserveApiResponse | null = null;
      try {
        data = JSON.parse(rawBody) as ReserveApiResponse;
      } catch {
        data = null;
      }

      if (!response.ok) {
        if (response.status === 409) {
          clearSlot();
          setSlotLoading(true);
          setRefreshSlots(v => v + 1);
        }
        throw new Error(
          data?.message ??
            "送信に失敗しました。サーバーから不正なレスポンスが返されました。",
        );
      }

      if (!data || data.success !== true) {
        throw new Error(
          data?.message ?? "予約処理が完了していないため送信を中止しました。",
        );
      }

      setStatus("success");
      setSelectedDate("");
      setSelectedSlotStart("");
      setSelectedSlotEnd("");
      const reservationEventId =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now()}`;
      const thanksUrl = new URL("/thanks", window.location.origin);
      const attribution = new URLSearchParams(window.location.search);
      for (const key of ["lp", "utm_source", "utm_medium", "utm_campaign", "utm_id", "utm_content", "utm_term", "fbclid", "gclid"]) {
        if (attribution.has(key)) thanksUrl.searchParams.set(key, attribution.get(key)!);
      }
      thanksUrl.searchParams.set("reservation_complete", "1");
      thanksUrl.searchParams.set("event_id", reservationEventId);

      try { window.sessionStorage.setItem("nf_pending_meta_lead", reservationEventId); } catch { /* Storage may be unavailable. */ }
      window.location.assign(thanksUrl.toString());
    } catch (error) {
      submissionInFlightRef.current = false;
      setStatus("error");
      trackGtagEvent("submit_error", {
        event_category: "reservation",
        form_id: "reserve-form",
        error_type: "request_failed",
      });
      setMessage(
        error instanceof Error
          ? error.message
          : "送信に失敗しました。時間をおいて再度お試しください。",
      );
    }
  }

  function trackFormStartIfNeeded() {
    if (hasTrackedFormStartRef.current) return;
    hasTrackedFormStartRef.current = true;

    trackGtagEvent("form_start", {
      event_category: "reservation",
      event_label: "reserve_form_start",
      form_id: "reserve-form",
      form_name: "reserve_form",
      form_destination: "/api/reserve",
    });
  }

  function trackContactStartIfNeeded() {
    trackFormStartIfNeeded();
    setContactError("");
    if (hasTrackedContactStartRef.current) return;
    hasTrackedContactStartRef.current = true;
    trackGtagEvent("contact_started", {
      event_category: "reservation",
      form_id: "reserve-form",
    });
  }

  return (
    <form id="reserve-form" onSubmit={handleSubmit} className="space-y-6">
      <section
        id="reservation-date"
        className="scroll-mt-24 rounded-2xl border border-[#e1e6de] bg-[#ffffff] p-4 sm:p-5"
      >
        <div className="mb-3 flex items-center gap-2">
          <p className="text-base font-black text-[#3d5547]">ご希望の日時</p>
          <span className="rounded-full bg-[#5f826a] px-2 py-0.5 text-[10px] font-bold text-white">
            必須
          </span>
        </div>

        {/* 週ナビゲーション */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="前の週"
            onClick={() => changeWeek(-1)}
            disabled={weekOffset === 0 || slotLoading || status === "submitting"}
            className="inline-flex h-9 items-center gap-1 rounded-full border border-[#e1e6de] bg-white px-3 text-sm font-black text-[#b08d46] transition hover:bg-[#f6f8f3] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span aria-hidden>‹</span>
            <span className="hidden sm:inline">前の週</span>
          </button>
          <p className="text-sm font-black text-[#3d5547]">
            {formatMonthDay(weekDates[0])} 〜 {formatMonthDay(weekDates[6])}
          </p>
          <button
            type="button"
            aria-label="次の週"
            onClick={() => changeWeek(1)}
            disabled={slotLoading || status === "submitting"}
            className="inline-flex h-9 items-center gap-1 rounded-full border border-[#e1e6de] bg-white px-3 text-sm font-black text-[#b08d46] transition hover:bg-[#f6f8f3]"
          >
            <span className="hidden sm:inline">次の週</span>
            <span aria-hidden>›</span>
          </button>
        </div>

        {slotLoading ? (
          <div className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-[#e1e6de] bg-white py-10 text-sm font-bold text-[#7d867f]">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#e1e6de] border-t-[#5f826a]" />
            空き状況を読み込み中...
          </div>
        ) : (
          <>
            {/* 日付選択（横スクロール可能なチップ） */}
            <div className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
              {weekDates.map((dateObj) => {
                const dateKey = formatDateKey(dateObj);
                const dayLabel = formatWeekday(dateObj);
                const day = dayAvailabilities.find((item) => item.date === dateKey);
                const openCount = day?.slots.filter((slot) => slot.available).length ?? 0;
                const isActive = activeDateKey === dateKey;
                const weekdayColor =
                  dayLabel === "土"
                    ? "text-sky-600"
                    : dayLabel === "日"
                      ? "text-rose-600"
                      : "text-[#5f6862]";
                return (
                  <button
                    key={dateKey}
                    type="button"
                    onClick={() => {
                      trackFormStartIfNeeded();
                      if (dateKey !== activeDateKey) clearSlot();
                      setActiveDateKey(dateKey);
                      trackGtagEvent("date_selected", {
                        event_category: "reservation",
                        form_id: "reserve-form",
                      });
                    }}
                    className={`flex min-w-[3.6rem] flex-shrink-0 flex-col items-center rounded-xl border px-2 py-2 transition ${
                      isActive
                        ? "border-[#5f826a] bg-[#5f826a] text-white shadow-[0_8px_18px_rgba(61,85,71,0.25)]"
                        : "border-[#e1e6de] bg-white hover:border-[#5f826a]/50"
                    }`}
                  >
                    <span
                      className={`text-[0.7rem] font-bold ${
                        isActive ? "text-white/85" : weekdayColor
                      }`}
                    >
                      {dayLabel}
                    </span>
                    <span
                      className={`text-base font-black leading-tight ${
                        isActive ? "text-white" : "text-[#3d5547]"
                      }`}
                    >
                      {formatMonthDay(dateObj)}
                    </span>
                    <span
                      className={`mt-0.5 text-[0.6rem] font-bold ${
                        isActive
                          ? "text-white/85"
                          : openCount > 0
                            ? "text-[#779d82]"
                            : "text-[#aab3ab]"
                      }`}
                    >
                      {openCount > 0 ? `空き${openCount}` : "満"}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 選択した日の時間枠 */}
            {(() => {
              const day = dayAvailabilities.find((item) => item.date === activeDateKey);
              const slots = day?.slots ?? [];
              const hasOpen = slots.some((slot) => slot.available);
              return (
                <div className="mt-3 rounded-xl border border-[#e1e6de] bg-white p-3 sm:p-4">
                  {slots.length === 0 ? (
                    <p className="py-6 text-center text-sm font-bold text-[#7d867f]">
                      この日は予約枠がありません。
                    </p>
                  ) : !hasOpen ? (
                    <p className="py-6 text-center text-sm font-bold text-[#7d867f]">
                      この日は満員です。別の日をお選びください。
                    </p>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {slots.map((slot) => {
                        const selected = selectedSlotStart === slot.startIso;
                        return (
                          <button
                            key={slot.startIso}
                            type="button"
                            disabled={!slot.available}
                            onClick={() => {
                              trackFormStartIfNeeded();
                              setSelectedDate(activeDateKey);
                              selectedSlotStartRef.current = slot.startIso;
                              setSelectedSlotStart(slot.startIso);
                              setSelectedSlotEnd(slot.endIso);
                              trackGtagEvent("slot_selected", {
                                event_category: "reservation",
                                form_id: "reserve-form",
                              });
                              window.requestAnimationFrame(() => {
                                document.getElementById("contact-details")?.scrollIntoView({
                                  behavior: "smooth",
                                  block: "start",
                                });
                              });
                            }}
                            className={`flex min-h-[3rem] flex-col items-center justify-center rounded-xl border text-sm font-black transition ${
                              !slot.available
                                ? "cursor-not-allowed border-[#f4f7f2] bg-[#f4f7f2] text-[#aab3ab] line-through"
                                : selected
                                  ? "border-[#5f826a] bg-[#5f826a] text-white shadow-[0_8px_18px_rgba(61,85,71,0.25)]"
                                  : "border-[#e1e6de] bg-white text-[#3d5547] hover:border-[#5f826a] hover:bg-[#f6f8f3]"
                            }`}
                          >
                            {slot.label}
                            <span
                              className={`mt-0.5 text-[0.6rem] font-bold ${
                                !slot.available
                                  ? "text-[#aab3ab]"
                                  : selected
                                    ? "text-white/85"
                                    : "text-[#779d82]"
                              }`}
                            >
                              {slot.available ? "空き" : "×"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}
          </>
        )}

        <p className="mt-3 text-xs font-bold text-[#7d867f]">
          営業時間: 11:00〜20:00（60分枠）
        </p>
        {selectedSlotStart ? (
          <p
            className="mt-3 rounded-xl bg-[#f0f3ed] px-4 py-3 text-sm font-black text-[#617544]"
            aria-live="polite"
          >
            ✓ {selectedDate.replace(/-/g, "/")} {new Date(selectedSlotStart).toLocaleTimeString("ja-JP", { timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit" })}〜（約60分）
            <br />続けて連絡先をご入力ください。
          </p>
        ) : null}
        <input type="hidden" name="slotStartIso" value={selectedSlotStart} required />
        <input type="hidden" name="slotEndIso" value={selectedSlotEnd} required />
        <input type="hidden" name="selectedDate" value={selectedDate} required />
      </section>

      <div id="contact-details" className="scroll-mt-24">
        <label htmlFor="name" className="text-body-sm font-semibold text-slate-700">
          お名前 <span className="text-[#5f826a]">必須</span>
        </label>
        <input
          id="name"
          name="name"
          type="text"
          required
          autoComplete="name"
          onFocus={trackContactStartIfNeeded}
          className="mt-1.5 w-full rounded-xl border border-[#dfe6dd] bg-white px-4 py-3 text-body text-slate-900 outline-none transition focus:border-[#5f826a] focus:ring-2 focus:ring-[#5f826a]/25"
          placeholder="山田 花子"
        />
      </div>

      <fieldset
        className={`rounded-2xl border p-4 ${
          contactError ? "border-rose-400 bg-rose-50/40" : "border-[#dfe6dd] bg-[#ffffff]"
        }`}
        aria-describedby={contactError ? "contact-error" : "contact-help"}
      >
        <legend className="px-1 text-body-sm font-semibold text-slate-700">
          ご連絡先 <span className="text-[#5f826a]">どちらか1つ必須</span>
        </legend>
        <p id="contact-help" className="mb-3 text-xs font-medium text-slate-500">
          電話番号かメールアドレスのどちらかだけで予約できます。
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="phone" className="text-body-sm font-semibold text-slate-700">
              電話番号
            </label>
            <input
              id="phone"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              onFocus={trackContactStartIfNeeded}
              onChange={() => setContactError("")}
              aria-invalid={contactError ? true : undefined}
              className="mt-1.5 w-full rounded-xl border border-[#dfe6dd] bg-white px-4 py-3 text-body text-slate-900 outline-none transition focus:border-[#5f826a] focus:ring-2 focus:ring-[#5f826a]/25"
              placeholder="090-1234-5678"
            />
          </div>
          <div>
            <label htmlFor="email" className="text-body-sm font-semibold text-slate-700">
              メールアドレス
            </label>
            <input
              id="email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              onFocus={trackContactStartIfNeeded}
              onChange={() => setContactError("")}
              aria-invalid={contactError ? true : undefined}
              className="mt-1.5 w-full rounded-xl border border-[#dfe6dd] bg-white px-4 py-3 text-body text-slate-900 outline-none transition focus:border-[#5f826a] focus:ring-2 focus:ring-[#5f826a]/25"
              placeholder="example@email.com"
            />
          </div>
        </div>
        {contactError ? (
          <p id="contact-error" className="mt-3 text-sm font-bold text-rose-700" role="alert">
            {contactError}
          </p>
        ) : null}
      </fieldset>

      <div>
        <label htmlFor="note" className="text-body-sm font-semibold text-slate-700">
          ご相談内容 <span className="text-xs font-medium text-slate-400">（任意）</span>
        </label>
        <textarea
          id="note"
          name="note"
          rows={3}
          onFocus={trackContactStartIfNeeded}
          className="mt-1.5 w-full rounded-xl border border-[#dfe6dd] bg-white px-4 py-3 text-body text-slate-900 outline-none transition focus:border-[#5f826a] focus:ring-2 focus:ring-[#5f826a]/25"
          placeholder="気になることがあればご入力ください"
        />
      </div>

      <div className="rounded-2xl bg-[#f0f3ed] px-4 py-3 text-center text-xs font-bold leading-relaxed text-[#617544]">
        送信後に予約内容をご案内します。変更・キャンセルもご相談いただけます。
      </div>
      <p className="text-center text-sm leading-relaxed text-slate-600">
        ご希望の日時がない・予約操作でお困りの方は<br />
        <a href="tel:09018195050" className="font-bold text-[#b08d46] underline">090-1819-5050へ電話で相談</a>
      </p>

      <button
        type="submit"
        disabled={status === "submitting" || slotLoading || !selectedSlotStart || selectedDate !== activeDateKey}
        className="inline-flex min-h-[52px] w-full items-center justify-center rounded-full bg-[#5f826a] px-6 py-3 text-body font-semibold text-white shadow-md shadow-[#5f826a]/35 transition hover:bg-[#4f735b] disabled:cursor-not-allowed disabled:opacity-70"
      >
        {status === "submitting" ? "送信中..." : "この内容で体験を予約する"}
      </button>

      {message ? (
        <p
          className={`text-body-sm font-medium ${
            status === "success" ? "text-emerald-700" : "text-rose-700"
          }`}
          role={status === "error" ? "alert" : undefined}
        >
          {message}
        </p>
      ) : null}

    </form>
  );
}
