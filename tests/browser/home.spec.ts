import { expect, test } from "@playwright/test";

test("the home page shows the starter's placeholder", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByAltText("Your app will live here!")).toBeVisible();
});
