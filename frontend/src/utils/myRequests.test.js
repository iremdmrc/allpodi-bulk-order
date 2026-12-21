import { beforeEach, describe, expect, it } from "vitest";
import { forgetRequest, readMyRequests, rememberRequest } from "./myRequests";

const KEY = "allpodi.myRequests";

// The helpers only use window.localStorage, so a plain object stands in for the browser.
function memoryStorage() {
  let store = {};
  return {
    getItem: (key) => (key in store ? store[key] : null),
    setItem: (key, value) => {
      store[key] = String(value);
    },
    removeItem: (key) => {
      delete store[key];
    },
  };
}

beforeEach(() => {
  globalThis.window = { localStorage: memoryStorage() };
});

describe("myRequests", () => {
  it("starts empty", () => {
    expect(readMyRequests()).toEqual([]);
  });

  it("keeps submitted requests, newest first", () => {
    rememberRequest({ reference: "RFQ-1", bidsToken: "token-1", itemCount: 1 });
    rememberRequest({ reference: "RFQ-2", bidsToken: "token-2", itemCount: 2 });
    expect(readMyRequests().map((entry) => entry.reference)).toEqual(["RFQ-2", "RFQ-1"]);
  });

  it("replaces an entry that has the same token", () => {
    rememberRequest({ reference: "RFQ-1", bidsToken: "token-1", itemCount: 1 });
    rememberRequest({ reference: "RFQ-1", bidsToken: "token-1", itemCount: 3 });
    const list = readMyRequests();
    expect(list).toHaveLength(1);
    expect(list[0].itemCount).toBe(3);
  });

  it("does not save a submit that came back without a token", () => {
    rememberRequest({ reference: "RFQ-3", bidsToken: undefined });
    expect(readMyRequests()).toEqual([]);
  });

  it("forgets one request and keeps the others", () => {
    rememberRequest({ reference: "RFQ-1", bidsToken: "token-1" });
    rememberRequest({ reference: "RFQ-2", bidsToken: "token-2" });
    forgetRequest("token-1");
    expect(readMyRequests().map((entry) => entry.bidsToken)).toEqual(["token-2"]);
  });

  it("treats corrupt storage as an empty list", () => {
    window.localStorage.setItem(KEY, "{not json");
    expect(readMyRequests()).toEqual([]);
  });

  it("keeps at most 50 requests", () => {
    for (let index = 0; index < 55; index += 1) {
      rememberRequest({ reference: `RFQ-${index}`, bidsToken: `token-${index}` });
    }
    const list = readMyRequests();
    expect(list).toHaveLength(50);
    expect(list[0].reference).toBe("RFQ-54");
  });
});
