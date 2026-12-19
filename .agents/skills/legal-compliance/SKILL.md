---
name: legal-compliance
description: Use when a change collects, stores, displays, exports, logs or deletes personal data; adds or swaps a third-party service, SDK, analytics or AI API; touches sign-up, consent, the terms or privacy pages, minors, payments, orders, invoices, user-generated content, promotional messages, data retention or hosting location. Also use when the owner asks whether something is legal or compliant, or when a security incident is found.
---

# Legal compliance gate

The register is `docs/legal-compliance.md`: Vietnamese law in force, the processing record (§2), the
control map (§5) and the open gaps `R-xx` (§6). This skill says **when** a change needs it and
**what the agent does**: warn the owner before building, then keep the register true.

The agent is not a lawyer. Every legal claim carries the register's confidence tag (`[NV]`, `[TT]`,
`[KT]`); the owner decides, a Vietnamese lawyer confirms.

## Steps

1. **Match.** Compare the change with the trigger table below. No row matches ⇒ the skill is done.
2. **Read.** For each matched row, read the cited register section and every open `R-xx` it names.
3. **Warn — before implementing.** Put this block in the spec or plan, and in the reply to the
   owner. Done when every matched row has a line.

   ```markdown
   > ⚖️ **Cảnh báo pháp lý — <tính năng>**
   >
   > - <điều thay đổi chạm vào> → <văn bản, điều> [NV|TT|KT] — <việc thay đổi này phải làm> (R-xx)
   > - Cần owner / luật sư quyết: <câu hỏi>
   ```

   A matched row that adds a P0 gap or widens an open P0 gap (R-01 … R-06, R-08) ⇒ wait for the
   owner's answer before building.

4. **Build to the requirement** in the "Must do" column.
5. **Keep the register true — same change:** §2.2 data inventory, §2.3 processors, §5 controls,
   §6 gap status (`ĐÃ ĐÓNG (D-xxx)`, keep the row), §9 history. Then regenerate the reading copy:
   `node .agents/skills/legal-compliance/build-html.mjs`. Name the `R-xx` in the Decision Log entry.

## Trigger table

| The change…                                                                                                         | Law (register §)                                             | Must do                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Adds a personal-data field, form input, upload or tracking of a person                                              | Luật 91/2025 Đ.9, Đ.11 (§3.1)                                | Collect the minimum; optional unless the service needs it; covered by the privacy text; row in §2.2.                                                                                                                   |
| Adds or swaps a vendor, SDK, CDN, analytics, AI API, email or storage provider                                      | Luật 91 Đ.20; Luật ANM 116/2025 + NĐ 333/2026 (§3.2)         | Row in §2.3 with region; privacy processor list updated; cross-border dossier input (R-01); DPA link (R-17). Analytics loads only after consent (R-03).                                                                |
| Moves the database, files or logs, or picks a hosting region                                                        | Luật ANM 116/2025, NĐ 333/2026 (§3.2)                        | Record the region in §2.3; check against data-in-Vietnam duty (R-02).                                                                                                                                                  |
| Touches sign-up, sign-in, OAuth, magic link, consent or `src/components/Legal/content.ts`                           | Luật 91 Đ.9; Luật GDĐT 20/2023 (§3.3)                        | Every account-creating path shows the terms and stamps `termsAcceptedAt` only on a real acceptance (R-04). Text change ⇒ vi + en together, bump `LEGAL_EFFECTIVE_DATE` (it is also `termsVersion`), re-consent (R-09). |
| Shows, shares or publishes a learner's identity or work (leaderboard, public profile, share link, certificate page) | Luật 91 Đ.24; Luật Trẻ em Đ.33 (§3.1, §3.4)                  | Private by default; learner-identifying output needs the learner's (and for minors, the parent's) consent (R-05).                                                                                                      |
| Exports or displays another person's data (Excel/CSV/JSON, roster, gradebook, admin view)                           | Luật 91 minimisation (§3.1)                                  | Only the columns the job needs; owner/admin only (load `rbac`); list the export in §2.2.                                                                                                                               |
| Writes a log line, analytics event or error report                                                                  | Luật 91 minimisation; NĐ 333 log retention (§3.2)            | Route through `src/lib/observability/redact.ts` / `request-meta.ts`; raw IP, email or token never reach a log; note retention (R-10).                                                                                  |
| Deletes, purges or sets retention for data                                                                          | Luật 91 Đ.14 (§3.1)                                          | Delete across Postgres + R2 + Cloudinary + Bunny (R-07); keep orders and invoices for the accounting period.                                                                                                           |
| Touches pricing, checkout, orders, refunds, receipts or payment webhooks                                            | Luật TMĐT 122/2025; Luật BVQLNTD 19/2023; NĐ 123/2020 (§3.3) | Seller identity on the page (R-08); store the minimal payment payload (R-12); invoice path (R-11). Load `entitlements`.                                                                                                |
| Adds user-generated content: discussion, upload, public course, comment                                             | SHTT + NĐ 17/2023; Luật ANM 2025 (§3.4)                      | A way to report and hide it (R-15); sanitize on render (load `rbac`).                                                                                                                                                  |
| Sends an email or notification with promotional content                                                             | NĐ 91/2020; Luật 91 Đ.28 (§3.4)                              | Only to `NotificationPreference.marketingOptIn = true`; unsubscribe link in every message.                                                                                                                             |
| Shows content an AI model produced (transcript, suggestion, grading)                                                | Luật AI 134/2025 (§3.4)                                      | Label it as automatic (R-22).                                                                                                                                                                                          |
| Adds teacher-paid tutoring, class fees or teacher payouts                                                           | TT 29/2024 sửa bởi TT 19/2026 (§3.4)                         | Terms place the business-registration duty on the teacher (R-14).                                                                                                                                                      |
| Finds a breach, leak or unauthorised access                                                                         | Luật 91 Đ.23 (§3.1)                                          | Stop and tell the owner at once: the 72-hour clock to the Ministry of Public Security starts at discovery (R-06).                                                                                                      |

## Rules

- Legal duties are not tier features: consent, deletion, export and unsubscribe stay open on every tier
  (`entitlements` gates paid behaviour only).
- A legal claim in code comments, docs or replies cites the law and article and carries the
  confidence tag. Unknown ⇒ write "chưa xác minh" and add the question to register §7.
- New law, new decree or a changed article ⇒ update register §3 first, then this table.

## Existing debt is not precedent

- A comment in `src/components/Legal/content.ts` still names Nghị định 13/2023, replaced by NĐ
  356/2025 on 2026-01-01; the register §5 row still says the page cites it — re-check the visible
  text when you touch it.
- Open legal-decision issues wait for the owner or a lawyer: #92 #107 #111 #112 #137 #139 #140, #5.
- Orders have no retention limit yet (R-12, #112).
- Access logs are kept 30 days (R-10, #140).
