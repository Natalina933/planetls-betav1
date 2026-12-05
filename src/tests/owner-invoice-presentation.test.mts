import {test} from "node:test";
import assert from "node:assert/strict";
import {invoiceTotals,invoiceAmount,invoiceStatusLabel,isInvoiceAwaitingPayment} from "../app/dashboard/owner/factures/invoicePresentation.ts";

test("invoice totals separate currencies and exclude drafts/canceled without fabricating payments", () => {
  const row = {status:"issued",total_amount:100,paid_amount:40,balance_amount:60,currency:"EUR"};
  const totals=invoiceTotals([row,{...row,currency:"USD"},{...row,status:"canceled"},{...row,status:"draft"}]);
  assert.deepEqual(totals,[{currency:"EUR",total:100,paid:40,balance:60},{currency:"USD",total:100,paid:40,balance:60}]);
  assert.equal(invoiceTotals([row,{...row,paid_amount:null}])[0].paid,null);
  assert.equal(invoiceAmount(null),"—");
  assert.equal(invoiceStatusLabel("partially_paid"),"Partiellement réglée");
});

test("Le suivi des règlements exclut les brouillons sans perdre les factures restant à suivre", () => {
  const invoices = [
    { id: "provisional", status: "draft" },
    { id: "issued", status: "issued" },
    { id: "partial", status: "partially_paid" },
    { id: "late", status: "overdue" },
    { id: "settled", status: "paid" },
    { id: "canceled", status: "canceled" },
    { id: "legacy-open", status: "open" },
    { id: "legacy-unknown", status: null },
  ];
  assert.deepEqual(invoices.filter(row => isInvoiceAwaitingPayment(row.status)).map(row => row.id),
    ["issued", "partial", "late", "legacy-open", "legacy-unknown"]);
  assert.equal(invoices.filter(row => row.status === "draft").length, 1);
  assert.equal(invoices.length, 8);
});
