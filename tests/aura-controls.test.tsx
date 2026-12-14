import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  AuraButton, AuraCheckboxField, AuraCopyButton, AuraHoldConfirm, AuraRadioGroup, AuraTabs, AuraTextField, AuraToggleField,
} from "../src/components/AuraControls";

// Server render == the pre-hydration / reduced-motion / no-JS state. Every control must degrade to a working native control.
const html = (node: React.ReactElement) => renderToStaticMarkup(node);

test("AuraButton renders a native submit-capable button before Aura is ready", () => {
  const out = html(createElement(AuraButton, { onClick: () => {}, children: "Publish chapter" }));
  assert.match(out, /<button[^>]*type="button"/);
  assert.match(out, /Publish chapter/);
  assert.doesNotMatch(out, /<aura-/);
});

test("AuraButton fallback honours disabled", () => {
  assert.match(html(createElement(AuraButton, { onClick: () => {}, disabled: true, children: "Go" })), /disabled=""/);
});

test("AuraHoldConfirm fallback is a native button", () => {
  const out = html(createElement(AuraHoldConfirm, { label: "Delete chapter", onConfirm: () => {} }));
  assert.match(out, /<button/);
  assert.match(out, /Delete chapter/);
});

test("AuraCopyButton fallback is a native button", () => {
  assert.match(html(createElement(AuraCopyButton, { text: "https://m2m.test/x", label: "Copy link" })), /<button[^>]*>Copy link/);
});

test("AuraTextField fallback keeps name, required and type for FormData/validation", () => {
  const out = html(createElement(AuraTextField, { name: "title", required: true, label: "Series title", type: "search", defaultValue: "x" }));
  assert.match(out, /<input[^>]*name="title"/);
  assert.match(out, /required=""/);
  assert.match(out, /type="search"/);
  assert.match(out, /value="x"/);
});

test("AuraCheckboxField fallback keeps name, value, required and the label content", () => {
  const out = html(createElement(AuraCheckboxField, { name: "terms", value: "yes", required: true, label: "Accept" }, "I accept"));
  assert.match(out, /type="checkbox"/);
  assert.match(out, /name="terms"/);
  assert.match(out, /value="yes"/);
  assert.match(out, /required=""/);
  assert.match(out, /I accept/);
});

test("AuraToggleField fallback is a checkbox that reflects defaultChecked", () => {
  assert.match(html(createElement(AuraToggleField, { name: "replies", defaultChecked: true, label: "Replies" }, "Replies")), /checked=""/);
  assert.doesNotMatch(html(createElement(AuraToggleField, { name: "replies", label: "Replies" }, "Replies")), /checked=""/);
});

test("AuraRadioGroup fallback is a select posting the selected value", () => {
  const out = html(createElement(AuraRadioGroup, { name: "rating", label: "Content rating", defaultValue: "teen", options: [{ value: "everyone", label: "everyone" }, { value: "teen", label: "teen" }] }));
  assert.match(out, /<select[^>]*name="rating"/);
  assert.match(out, /<option[^>]*value="teen"[^>]*selected=""/);
});

test("AuraTabs fallback exposes tab semantics and the selected tab", () => {
  const out = html(createElement(AuraTabs, { label: "Sort comments", options: ["Oldest first", "Newest first"], selected: 1, onChange: () => {} }));
  assert.match(out, /role="tablist"/);
  assert.match(out, /aria-selected="true"[^>]*>Newest first|Newest first/);
  assert.equal((out.match(/role="tab"/g) ?? []).length, 2);
});
