-- 0228 — The Counsel is now positioned for law firms everywhere, not only
-- Africa (owner decision 2026-12-16). Reword the published knowledge base
-- facts that the website chat and the sales assistant quote.
--
-- Only positioning changes. Facts that are still true are left alone:
-- checkout is naira-only via Paystack and prices are in NGN, until USD
-- pricing is added. The knowledge_before_write trigger keeps the previous
-- wording in growth.knowledge_versions.

update growth.knowledge_documents
   set body = replace(body, 'practice management software for law firms across Africa', 'practice management software for law firms and lawyers everywhere')
 where title = 'What The Counsel is'
   and body like '%practice management software for law firms across Africa%';

update growth.knowledge_documents
   set body = replace(body, 'for firms across Africa', 'for law firms')
 where title = 'Cold email: 1, 2 or 3?'
   and body like '%for firms across Africa%';

update growth.knowledge_documents
   set body = replace(body, 'prices are per firm in naira, not per user', 'prices are per firm, not per user')
 where title = 'Objection: "We already use another system"'
   and body like '%prices are per firm in naira, not per user%';
