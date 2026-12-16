-- 0230 — US dollar pricing for firms outside Nigeria (owner decision 2026-12-16).
--
-- Per firm, not per user. Monthly $79 / $249 / $499; the quarterly,
-- six-monthly and yearly prices keep the same discounts as the naira prices
-- (yearly = 10 months). Nigeria keeps its naira prices.
--
-- USD is offered at sign-up and in Plan & Billing but paid by bank transfer
-- (request_manual_payment / invoice request) until Paystack enables
-- international payments; see OFFERED_CURRENCIES / cardPayable in
-- src/shared/lib/currencies.ts. Keep src/features/landing/lib/pricing-data.ts
-- in step with these numbers.

insert into public.plan_prices (plan_id, currency, price_monthly, price_quarterly, price_semiannual, price_yearly)
select p.id, 'USD', v.m, v.q, v.s, v.y
  from (values
    ('starter',      79,  216,  406,  790),
    ('professional', 249,  672, 1285, 2490),
    ('business',     499, 1347, 2575, 4990)
  ) as v(key, m, q, s, y)
  join public.plans p on p.key = v.key
on conflict (plan_id, currency) do update
   set price_monthly = excluded.price_monthly,
       price_quarterly = excluded.price_quarterly,
       price_semiannual = excluded.price_semiannual,
       price_yearly = excluded.price_yearly,
       updated_at = now();

-- What the website chat and sales assistant quote.
update growth.knowledge_documents
   set body = replace(replace(replace(replace(replace(body,
       'All prices are in Nigerian naira (NGN) and are per firm, not per user.',
       'All prices are per firm, not per user. Firms in Nigeria pay in Nigerian naira (NGN); firms everywhere else pay in US dollars (USD).'),
       'Basic: N15,000 per month (N41,000 per quarter, N77,000 for 6 months, N150,000 per year).',
       'Basic: $79 per month ($216 per quarter, $406 for 6 months, $790 per year); in Nigeria N15,000 per month (N41,000 per quarter, N77,000 for 6 months, N150,000 per year).'),
       'Professional: N50,000 per month (N135,000 per quarter, N258,000 for 6 months, N500,000 per year).',
       'Professional: $249 per month ($672 per quarter, $1,285 for 6 months, $2,490 per year); in Nigeria N50,000 per month (N135,000 per quarter, N258,000 for 6 months, N500,000 per year).'),
       'Business: N100,000 per month (N270,000 per quarter, N516,000 for 6 months, N1,000,000 per year).',
       'Business: $499 per month ($1,347 per quarter, $2,575 for 6 months, $4,990 per year); in Nigeria N100,000 per month (N270,000 per quarter, N516,000 for 6 months, N1,000,000 per year).'),
       'Payment is by card or bank through Paystack.',
       'Firms in Nigeria pay by card or bank through Paystack. Firms paying in US dollars pay by bank transfer against an invoice for now; card payment in dollars is coming. Payroll and payslips currently follow Nigerian tax rules and are only available to firms paying in naira.')
 where title = 'Plans and prices' and status = 'published';

update growth.knowledge_documents
   set body = replace(body,
       'Payments: plans can currently only be paid in Nigerian naira (NGN) through Paystack; other currencies are not yet available at checkout.',
       'Payments: card checkout (Paystack) is in Nigerian naira only for now. Firms outside Nigeria are priced in US dollars and pay by bank transfer against an invoice until card payment in dollars is switched on. Payroll follows Nigerian tax rules (PAYE, pension, NHF) and is only available to firms paying in naira; there is no trust/IOLTA accounting module yet.')
 where title = 'Known limitations' and status = 'published';
