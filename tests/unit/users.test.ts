import { expect, test } from "vitest";
import { newUser, signed, signsLikeTheStack } from "../support/users";

/** How the data API answers a request carrying this token. */
async function dataApiStatus(token: string): Promise<number> {
  const url = process.env["SUPABASE_URL"] ?? "";
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? "";
  const answer = await fetch(`${url}/rest/v1/`, {
    headers: { apikey: key, authorization: `Bearer ${token}` },
  });
  return answer.status;
}

test("a test user acts as itself without signing in: the data API takes its token", async () => {
  const user = await newUser();
  expect(await dataApiStatus(user.token)).toBe(200);
  expect(await dataApiStatus(`${user.token}x`)).toBe(401);
});

test("a token signed with another secret is not the stack's", () => {
  expect(signsLikeTheStack(signed({ sub: "x" }))).toBe(true);
  expect(signsLikeTheStack(`${signed({ sub: "x" })}x`)).toBe(false);
});
