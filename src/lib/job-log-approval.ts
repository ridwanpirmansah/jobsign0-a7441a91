export type ApprovableJobLog = {
  id: string;
  employee_id: string;
};

export const ALL_EMPLOYEES = "all";

export function selectJobLogsForApproval<T extends ApprovableJobLog>(
  logs: T[],
  employeeId: string,
): T[] {
  if (employeeId === ALL_EMPLOYEES) return logs;
  return logs.filter((log) => log.employee_id === employeeId);
}
