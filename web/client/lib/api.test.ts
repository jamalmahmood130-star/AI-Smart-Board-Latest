import { api } from "./api";

const original = global.fetch;
afterEach(() => { global.fetch = original; });

test("sends the same-origin request header and handles no-content responses", async () => {
  const mock = jest.fn().mockResolvedValue(new Response(null, { status: 204 }));
  global.fetch = mock;
  await expect(api("/auth/logout", { method: "POST" })).resolves.toBeUndefined();
  expect(mock.mock.calls[0][0]).toBe("/api/auth/logout");
  expect(mock.mock.calls[0][1].headers.get("X-Smart-Board")).toBe("1");
});

test("returns the API's recovery message for a blocked sign-in", async () => {
  global.fetch = jest.fn().mockResolvedValue(Response.json({ detail: "Wait and try again." }, { status: 429 }));
  await expect(api("/auth/login", { method: "POST", body: "{}" })).rejects.toMatchObject({
    status: 429,
    message: "Wait and try again.",
  });
});
