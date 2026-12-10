import { describe, expect, it } from "vitest";
import { applyRounds, hitRate, type BotState, type Round, type Outcome } from "@/lib/strategy";

const r = (outcome: Outcome, id = Math.random().toString()): Round => ({ id, settledAt: "", outcome, player: 5, banker: 3 });
const base: BotState = { openSignal: { side: "player", stage: 0, baseId: "x" }, waitRounds: 0, greens: 0, reds: 0, streak: 0 };

describe("signal rules", () => {
  it("green on first hit, then waits one round", () => {
    const { state, events } = applyRounds(base, [r("player")]);
    expect(state.greens).toBe(1);
    expect(state.waitRounds).toBe(1);
    expect(events[0]).toMatchObject({ type: "green", kind: "first" });
    expect(events[1]).toMatchObject({ type: "score" });
  });
  it("tie counts as green", () => {
    const { events } = applyRounds(base, [r("tie")]);
    expect(events[0]).toMatchObject({ type: "green", kind: "tie" });
  });
  it("only one gale, then red and back to analysing", () => {
    const { state, events } = applyRounds(base, [r("banker"), r("banker")]);
    expect(events.map((e) => e.type)).toEqual(["gale", "red", "score"]);
    expect(state.reds).toBe(1);
    expect(state.openSignal).toBeNull();
    expect(state.waitRounds).toBe(0);
  });
  it("green on gale", () => {
    const { events } = applyRounds(base, [r("banker"), r("player")]);
    expect(events[1]).toMatchObject({ type: "green", kind: "gale" });
  });
  it("streak message from 3 greens in a row", () => {
    const { events } = applyRounds({ ...base, streak: 2, greens: 2 }, [r("player")]);
    expect(events.at(-1)).toEqual({ type: "streak", count: 3 });
  });
  it("hit rate", () => {
    expect(hitRate(18, 3).toFixed(1)).toBe("85.7");
  });
});
