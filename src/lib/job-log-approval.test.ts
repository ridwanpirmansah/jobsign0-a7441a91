import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { ALL_EMPLOYEES, selectJobLogsForApproval } from "./job-log-approval";

const logs = [
  { id: "astri-1", employee_id: "astri" },
  { id: "budi-1", employee_id: "budi" },
  { id: "astri-2", employee_id: "astri" },
];

describe("persetujuan job log berdasarkan karyawan", () => {
  test("karyawan terpilih tidak menyetujui job log karyawan lain", () => {
    assert.deepEqual(
      selectJobLogsForApproval(logs, "astri").map((log) => log.id),
      ["astri-1", "astri-2"],
    );
  });

  test("pilihan semua karyawan tetap menyetujui seluruh antrian", () => {
    assert.equal(selectJobLogsForApproval(logs, ALL_EMPLOYEES).length, 3);
  });
});
