# Technical data in EQ Jobs

21 November 2026 · U1 prototype

The Technical data tab in EQ Jobs opens the CICT-J526A-STS specification register. Admin and EQ Team can record a new value with a reason and an optional source. The change appears in the crane's Technical panel and the Admin specification register. Drawing and manual observations remain visible alongside the recorded value, and the register keeps the author, timestamp and previous entries. Admin retains formal source conflict decisions and specification definitions. Other roles with Jobs access can view the data.

The browser test `node tools/p02b/check_jobs_technical.mjs http://127.0.0.1:5355/index.html` passed. It exercised both writers, Management and FAC Team refusals, input validation, stale form rejection, preservation of observations, previous values, crane display, and phone layout. The C69 Jobs and History regression passed 17/17, the C68 component specification regression passed 13/13, and the C63 browser regression passed 68/68. The technical register follows the prototype's in-memory storage and resets on a full reload.
