import { test } from "node:test";
import assert from "node:assert/strict";
import Papa from "papaparse";
import { authenticateCronRequest } from "../integrations/supabase/cron-auth";

test("CSV escapes employee notes that could run as spreadsheet formulas", () => {
  for (const prefix of ["=", "+", "-", "@", "\t", "\r"]) {
    const note = prefix + "MALICIOUS()";
    const csv = Papa.unparse([{ note }], { escapeFormulae: true });
    const parsed = Papa.parse<{ note: string }>(csv, { header: true });
    assert.equal(parsed.data[0]?.note, "'" + note);
  }
});

test("CSV preserves normal notes and numeric wages", () => {
  const csv = Papa.unparse([{ note: "Hadir", wage: -100 }], { escapeFormulae: true });
  const parsed = Papa.parse(csv, { header: true, dynamicTyping: true });
  assert.deepEqual(parsed.data, [{ note: "Hadir", wage: -100 }]);
});

test("scheduled hooks reject public-key and unsigned calls", async () => {
  const secret = process.env["LOVABLE_CRON_SECRET"];
  const previous = process.env["LOVABLE_CRON_SECRET_PREVIOUS"];
  process.env["LOVABLE_CRON_SECRET"] = "test-only-credential";
  delete process.env["LOVABLE_CRON_SECRET_PREVIOUS"];
  try {
    assert.equal((await authenticateCronRequest(new Request("http://localhost", {headers:{apikey:"public"}})))?.status, 401);
    assert.equal((await authenticateCronRequest(new Request("http://localhost", {headers:{authorization:"Bearer public"}})))?.status, 401);
    assert.equal(await authenticateCronRequest(new Request("http://localhost", {headers:{authorization:"Bearer test-only-credential"}})), null);
  } finally {
    if (secret === undefined) delete process.env["LOVABLE_CRON_SECRET"]; else process.env["LOVABLE_CRON_SECRET"] = secret;
    if (previous === undefined) delete process.env["LOVABLE_CRON_SECRET_PREVIOUS"]; else process.env["LOVABLE_CRON_SECRET_PREVIOUS"] = previous;
  }
});
