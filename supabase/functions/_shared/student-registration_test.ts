import { escapeStudentHtml, isValidStudentEmail } from "./student-registration.ts";

Deno.test("student email validation rejects header injection and malformed addresses", () => {
  if (!isValidStudentEmail("student@example.org")) throw new Error("Valid email rejected");
  for (const value of ["not-an-email", "student@example.org\r\nBcc: other@example.org", "x <x@example.org>"]) {
    if (isValidStudentEmail(value)) throw new Error(`Invalid email accepted: ${value}`);
  }
});

Deno.test("welcome template escapes user-controlled HTML", () => {
  if (escapeStudentHtml("<img src=x onerror=alert(1)>") !== "&lt;img src=x onerror=alert(1)&gt;") {
    throw new Error("HTML was not escaped");
  }
});
