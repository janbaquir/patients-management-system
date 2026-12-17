-- E.164 numbers have 8 to 15 digits; match the API's E164_PATTERN (packages/contracts).
ALTER TABLE "patients"
  DROP CONSTRAINT "patients_phone_e164",
  ADD CONSTRAINT "patients_phone_e164" CHECK ("phoneNumber" ~ '^\+[1-9][0-9]{7,14}$');
