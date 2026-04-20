import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { SocketClient } from "./socket-client.js";

// Helper: access private internals for white-box testing
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function asAny(obj: unknown): any {
  return obj;
}

describe("SocketClient.handleMessage", () => {
  test("routes ANNOTATIONS_COMPLETE to correct pending request by requestId", () => {
    const client = new SocketClient();
    const internals = asAny(client);

    let resolved: unknown = null;
    const requestId = 12345;
    internals["pendingRequests"] = new Map([
      [requestId, (r: unknown) => { resolved = r; }],
    ]);

    const fakeResult = {
      success: true,
      elements: [],
      url: "https://example.com",
      viewport: { width: 1280, height: 720 },
    };

    // Call handleMessage via private access
    asAny(client)["handleMessage"]({ type: "ANNOTATIONS_COMPLETE", requestId, result: fakeResult });

    assert.deepEqual(resolved, fakeResult);
    assert.equal((internals["pendingRequests"] as Map<number, unknown>).size, 0);
  });

  test("resolves all pendings as cancelled on SESSION_REPLACED", () => {
    const client = new SocketClient();
    const internals = asAny(client);

    const results: unknown[] = [];
    internals["pendingRequests"] = new Map([
      [1, (r: unknown) => results.push(r)],
      [2, (r: unknown) => results.push(r)],
    ]);
    internals["dataBuffer"] = "some data";

    asAny(client)["handleMessage"]({
      type: "SESSION_REPLACED",
      reason: "replaced by terminal",
    });

    assert.equal(results.length, 2);
    for (const r of results) {
      const res = r as Record<string, unknown>;
      assert.equal(res["success"], false);
      assert.equal(res["cancelled"], true);
      assert.equal(res["reason"], "replaced by terminal");
    }
    assert.equal((internals["pendingRequests"] as Map<number, unknown>).size, 0);
    assert.equal(internals["dataBuffer"], "");
    assert.equal(internals["socket"], null);
  });
});

describe("SocketClient.annotate", () => {
  test("resolves with cancelled+timeout when timer fires (tiny timeout)", async () => {
    const client = new SocketClient();
    // Stub send so it doesn't fail without a real socket
    asAny(client)["send"] = () => {};

    const result = await client.annotate("https://example.com", 0.01 /* 10ms */);

    assert.equal(result.success, false);
    assert.equal(result.cancelled, true);
    assert.equal(result.reason, "timeout");
  });

  test("resolves immediately as cancelled+aborted with pre-aborted signal", async () => {
    const client = new SocketClient();
    asAny(client)["send"] = () => {};

    const controller = new AbortController();
    controller.abort();

    const result = await client.annotate("https://example.com", 30, controller.signal);

    assert.equal(result.success, false);
    assert.equal(result.cancelled, true);
    assert.equal(result.reason, "aborted");
  });
});
