Deno.serve(() => new Response(JSON.stringify({ error: 'Checkout desativado.' }), { status: 410, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }));
