export const MCP_APP_MIME = "text/html;profile=mcp-app";

function wrapWidget(title: string, body: string, script: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${title}</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;padding:14px;font-family:system-ui,-apple-system,sans-serif;background:#0f172a;color:#e2e8f0;font-size:13px}
  h2{margin:0 0 10px;font-size:15px;color:#f8fafc}
  table{width:100%;border-collapse:collapse;background:#1e293b;border-radius:8px;overflow:hidden}
  th,td{padding:8px 10px;text-align:left;border-bottom:1px solid #334155}
  th{color:#94a3b8;font-weight:600;font-size:11px;text-transform:uppercase}
  .badge{padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;display:inline-block}
  .paid{background:#14532d;color:#86efac}.pending{background:#713f12;color:#fde047}.cancelled{background:#7f1d1d;color:#fca5a5}
  .bar-row{display:flex;align-items:center;gap:8px;margin-bottom:8px}
  .bar-label{width:130px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .bar-track{flex:1;height:18px;background:#1e293b;border-radius:4px;overflow:hidden}
  .bar-fill{height:100%;background:linear-gradient(90deg,#3b82f6,#06b6d4)}
  .bar-val{width:80px;text-align:right;font-variant-numeric:tabular-nums}
  .row{display:flex;gap:8px;margin-bottom:8px;flex-wrap:wrap}
  input,select,button{padding:7px 10px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#f8fafc;font-size:13px}
  button{background:#3b82f6;border-color:#3b82f6;font-weight:600;cursor:pointer}
  button.sec{background:#334155;border-color:#475569}
  button:disabled{opacity:0.6;cursor:wait}
  .muted{color:#94a3b8;font-size:12px}
</style>
</head>
<body>
${body}
<script>
const pending = new Map();
let nextId = 1;
function rpc(method, params) {
  const id = nextId++;
  window.parent.postMessage({ jsonrpc: "2.0", id, method, params }, "*");
  return new Promise((res, rej) => pending.set(id, { res, rej }));
}
function notify(method, params) {
  window.parent.postMessage({ jsonrpc: "2.0", method, params }, "*");
}
window.addEventListener("message", (e) => {
  const msg = e.data;
  if (!msg || msg.jsonrpc !== "2.0") return;
  if (msg.id && pending.has(msg.id)) {
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? p.rej(msg.error) : p.res(msg.result);
    return;
  }
  if (msg.method === "ui/notifications/tool-result" && window.onToolResult) {
    window.onToolResult(msg.params);
  }
});
rpc("ui/initialize", {
  appInfo: { name: "stockroom-widget", version: "0.1.0" },
  appCapabilities: {},
  protocolVersion: "2026-01-26"
}).then(() => {
  notify("ui/notifications/initialized", {});
  if (window.onReady) window.onReady();
}).catch(() => {});
${script}
</script>
</body>
</html>`;
}

export const ORDERS_TABLE_HTML = wrapWidget(
  "Stockroom Orders",
  `<h2>Stockroom Orders</h2>
   <div class="row">
     <select id="status">
       <option value="">All statuses</option>
       <option value="paid">Paid</option>
       <option value="pending">Pending</option>
       <option value="cancelled">Cancelled</option>
     </select>
     <button class="sec" id="refresh">Filter</button>
   </div>
   <div id="out" class="muted">Waiting for orders...</div>`,
  `let gotInitial = false;
   function render(data) {
     gotInitial = true;
     const orders = data?.structuredContent?.orders || [];
     if (!orders.length) { document.getElementById("out").textContent = "No orders found."; return; }
     document.getElementById("out").innerHTML = "<table><thead><tr><th>Order</th><th>Customer</th><th>Date</th><th>Status</th><th>Total</th></tr></thead><tbody>" +
       orders.map(o => \`<tr><td>\${o.id}</td><td>\${o.customer_name}</td><td>\${o.order_date}</td><td><span class="badge \${o.status}">\${o.status}</span></td><td>\${o.total}</td></tr>\`).join("") +
       "</tbody></table>";
   }
   window.onToolResult = render;
   async function loadOrders() {
     const btn = document.getElementById("refresh");
     const status = document.getElementById("status").value || undefined;
     btn.disabled = true; btn.textContent = "Loading...";
     try {
       const res = await rpc("tools/call", { name: "list_orders", arguments: status ? { status } : {} });
       render(res);
     } catch { document.getElementById("out").textContent = "Failed to load orders."; }
     finally { btn.disabled = false; btn.textContent = "Filter"; }
   }
   document.getElementById("refresh").onclick = loadOrders;
   window.onReady = () => { if (!gotInitial) loadOrders(); };`,
);

export const SALES_CHART_HTML = wrapWidget(
  "Stockroom Sales Summary",
  `<h2>Sales Summary</h2>
   <div class="row">
     <button class="sec" data-g="month">By Month</button>
     <button class="sec" data-g="product">By Product</button>
     <button class="sec" data-g="customer">By Customer</button>
   </div>
   <div id="chart" class="muted">Waiting for summary...</div>`,
  `let gotInitial = false;
   function render(data) {
     gotInitial = true;
     const rows = data?.structuredContent?.rows || [];
     if (!rows.length) { document.getElementById("chart").textContent = "No paid sales data."; return; }
     const max = Math.max(...rows.map(r => Number(r.revenue || 0)), 1);
     document.getElementById("chart").innerHTML = rows.map(r => {
       const pct = Math.max(4, Math.round((Number(r.revenue || 0) / max) * 100));
       return \`<div class="bar-row"><div class="bar-label">\${r.label}</div><div class="bar-track"><div class="bar-fill" style="width:\${pct}%"></div></div><div class="bar-val">\${r.revenue}</div></div>\`;
     }).join("");
   }
   window.onToolResult = render;
   async function loadChart(groupBy, btn) {
     const btns = document.querySelectorAll("[data-g]");
     btns.forEach(b => b.disabled = true);
     const prev = btn?.textContent;
     if (btn) btn.textContent = "Loading...";
     try {
       const res = await rpc("tools/call", { name: "get_sales_summary", arguments: { groupBy } });
       render(res);
     } catch { document.getElementById("chart").textContent = "Failed to load summary."; }
     finally {
       if (btn && prev) btn.textContent = prev;
       btns.forEach(b => b.disabled = false);
     }
   }
   document.querySelectorAll("[data-g]").forEach(btn => {
     btn.onclick = () => loadChart(btn.dataset.g, btn);
   });
   window.onReady = () => { if (!gotInitial) loadChart("month"); };`,
);

export const ORDER_FORM_HTML = wrapWidget(
  "Create Stockroom Order",
  `<h2>Create Order</h2>
   <div class="row">
     <select id="cust">
       <option value="cust-1">Karachi Foods (cust-1)</option>
       <option value="cust-2">Lahore Mart (cust-2)</option>
       <option value="cust-3">Islamabad Cash (cust-3)</option>
     </select>
     <select id="prod">
       <option value="prod-1">Cooking Oil 5L (prod-1)</option>
       <option value="prod-2">Basmati Rice 10kg (prod-2)</option>
       <option value="prod-3">Sugar 50kg Bag (prod-3)</option>
     </select>
     <input id="qty" type="number" min="1" value="5" style="width:80px"/>
     <button id="submit">Place Order</button>
   </div>
   <div id="status" class="muted"></div>`,
  `window.onToolResult = (data) => {
     const txt = data?.content?.[0]?.text;
     if (txt) document.getElementById("status").textContent = txt;
   };
   document.getElementById("submit").onclick = async () => {
     const btn = document.getElementById("submit");
     const statusEl = document.getElementById("status");
     btn.disabled = true; btn.textContent = "Placing order...";
     statusEl.textContent = "Submitting...";
     try {
       const res = await rpc("tools/call", {
         name: "create_order",
         arguments: {
           customerId: document.getElementById("cust").value,
           status: "paid",
           items: [{ productId: document.getElementById("prod").value, quantity: Number(document.getElementById("qty").value || 1) }]
         }
       });
       statusEl.textContent = res?.content?.[0]?.text || "Order submitted.";
     } catch {
       statusEl.textContent = "Could not place order. Try from the Apps tab or tool call.";
     } finally {
       btn.disabled = false; btn.textContent = "Place Order";
     }
   };`,
);
