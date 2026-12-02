import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { detectColumns, domainOf, parseCsv } from "@/lib/leads/csv";
import { isPrivateIp, normalizeUrl } from "@/lib/playbook/crawl";

describe("csv import", () => {
  it("parses quotes, commas and newlines inside fields", () => {
    const rows = parseCsv('name,email,note\n"Lopez, Maria",maria@x.com,"line1\nline2"\nBob,bob@y.com,""\n');
    assert.deepEqual(rows[1], ["Lopez, Maria", "maria@x.com", "line1\nline2"]);
    assert.deepEqual(rows[2], ["Bob", "bob@y.com", ""]);
  });
  it("matches common header spellings", () => {
    const { mapping, ignored } = detectColumns(["First Name", "E-mail", "Phone Number", "Company", "Favorite color"]);
    assert.equal(mapping.firstName, 0);
    assert.equal(mapping.email, 1);
    assert.equal(mapping.phone, 2);
    assert.deepEqual(ignored, ["Favorite color"]);
  });
  it("finds the domain from an email or a URL", () => {
    assert.equal(domainOf("sam@summitroofing.com"), "summitroofing.com");
    assert.equal(domainOf("https://www.summitroofing.com/about"), "summitroofing.com");
    assert.equal(domainOf(""), null);
  });
});

describe("website crawl safety", () => {
  it("refuses private and local addresses", () => {
    for (const ip of ["127.0.0.1", "10.0.0.5", "192.168.1.1", "172.16.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "::ffff:127.0.0.1"]) {
      assert.ok(isPrivateIp(ip), ip);
    }
  });
  it("allows public addresses", () => {
    for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"]) assert.ok(!isPrivateIp(ip), ip);
  });
  it("normalizes website input and rejects junk", () => {
    assert.equal(normalizeUrl("summitroofing.com")?.href, "https://summitroofing.com/");
    assert.equal(normalizeUrl("ftp://x.com"), null);
    assert.equal(normalizeUrl("localhost"), null);
    assert.equal(normalizeUrl("  "), null);
  });
});
