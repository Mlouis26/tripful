import { describe, expect, it } from "vitest";
import { timeSelectInitialOption } from "./SetPlans";

describe("time select opening option", () => {
  const endOptions = ["14:15", "14:30", "14:45", "00:00", "12:00", "14:00"];

  it("opens an empty Ends list at the first option after the start", () => {
    expect(timeSelectInitialOption("", "14:00", endOptions)).toBe("14:15");
  });

  it("opens an Ends list with a value at that selected time", () => {
    expect(timeSelectInitialOption("00:00", "14:00", endOptions)).toBe("00:00");
  });

  it("keeps an empty Starts list around noon", () => {
    expect(timeSelectInitialOption("", undefined, ["00:00", "12:00", "23:45"])).toBe("12:00");
  });
});
