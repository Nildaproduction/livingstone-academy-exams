import { allowedGmailAccount, corsHeaders, OFFICIAL_EMAIL } from "./gmail.ts";

Deno.test("official Gmail account is authorized", () => {
  if (OFFICIAL_EMAIL !== "hellolivingstoneacademy@gmail.com") throw new Error("Wrong official account");
  if (!allowedGmailAccount("hellolivingstoneacademy@gmail.com")) throw new Error("Official account rejected");
  if (!allowedGmailAccount("livingstonmwaki12@gmail.com")) throw new Error("Second authorized account rejected");
  if (allowedGmailAccount("student@example.com")) throw new Error("Student account was authorized");
});

Deno.test("CORS rejects non-Academy origins", () => {
  if (corsHeaders("https://nildaproduction.github.io")["Access-Control-Allow-Origin"] !== "https://nildaproduction.github.io") {
    throw new Error("Academy origin rejected");
  }
  if (corsHeaders("https://example.com")["Access-Control-Allow-Origin"] !== "null") {
    throw new Error("Unknown origin was allowed");
  }
});
