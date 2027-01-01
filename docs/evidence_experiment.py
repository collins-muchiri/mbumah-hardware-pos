"""Standalone SQLite reference experiment, not a test of the deployed POS."""
import json
import sqlite3

db = sqlite3.connect(":memory:")
db.executescript("""
CREATE TABLE stock(branch TEXT, sku TEXT, qty INTEGER CHECK(qty >= 0), PRIMARY KEY(branch, sku));
CREATE TABLE sale(id TEXT PRIMARY KEY, branch TEXT, qty INTEGER, total INTEGER);
INSERT INTO stock VALUES ('A', 'CEMENT', 20), ('B', 'CEMENT', 8);
""")
def checkout(sale_id, branch, qty):
    try:
        with db:
            db.execute("INSERT INTO sale VALUES (?, ?, ?, ?)", (sale_id, branch, qty, qty * 800))
            cur = db.execute("UPDATE stock SET qty=qty-? WHERE branch=? AND sku='CEMENT' AND qty>=?", (qty, branch, qty))
            if cur.rowcount != 1:
                raise ValueError("insufficient stock")
        return True
    except (sqlite3.IntegrityError, ValueError):
        return False

assert checkout("S1", "A", 5)
assert not checkout("S1", "A", 5)
assert not checkout("S2", "B", 9)
stocks = dict(db.execute("SELECT branch, qty FROM stock"))
count, total = db.execute("SELECT count(*), sum(total) FROM sale").fetchone()
assert stocks == {"A": 15, "B": 8} and (count, total) == (1, 4000)
print(json.dumps({"stock_A": stocks["A"], "stock_B": stocks["B"], "committed_sales": count, "sales_kes": total, "duplicate_rejected": True, "oversell_rejected": True}, sort_keys=True))
