require "webrick"
require "fileutils"
require_relative "oneask"
require_relative "http_server"

admin_token = ENV["ONEASK_ADMIN_TOKEN"]
if admin_token.to_s.empty?
  abort "ONEASK_ADMIN_TOKEN is required. Set a long random token before starting the API."
end
if admin_token.bytesize < 32
  abort "ONEASK_ADMIN_TOKEN must be at least 32 bytes. Generate one with: ruby -rsecurerandom -e 'puts SecureRandom.hex(32)'"
end

app = OneAsk::App.new
port = Integer(ENV.fetch("PORT", "8000"))
host = ENV.fetch("HOST", "127.0.0.1")
allowed_origin = ENV.fetch("ONEASK_ALLOWED_ORIGIN", "http://localhost:5173")
sweep_interval = Float(ENV.fetch("ONEASK_FOLLOW_UP_SWEEP_INTERVAL_SECONDS", "60"))
unless sweep_interval.finite? && sweep_interval.positive?
  abort "ONEASK_FOLLOW_UP_SWEEP_INTERVAL_SECONDS must be a finite number greater than zero"
end
generated = app.generate_due_follow_ups
warn("Generated #{generated} overdue follow-up draft(s).") if generated.positive?

server = OneAsk::HTTPServer.new(
  BindAddress: host,
  Port: port,
  AccessLog: [],
  Logger: WEBrick::Log.new($stderr, WEBrick::Log::WARN),
  MaxClients: 32
)

class OneAskApiHandler < WEBrick::HTTPServlet::ProcHandler
  alias do_PATCH do_GET
  alias do_DELETE do_GET
  alias do_OPTIONS do_GET
end

api_handler = OneAskApiHandler.new(proc do |request, response|
  origin = request["Origin"]
  allowed_origins = [allowed_origin, "http://127.0.0.1:5173", "http://localhost:5174", "http://127.0.0.1:5174"].compact
  if origin && allowed_origins.include?(origin)
    response["Access-Control-Allow-Origin"] = origin
    response["Vary"] = "Origin"
  end
  response["Access-Control-Allow-Methods"] = "GET, POST, PATCH, DELETE, OPTIONS"
  response["Access-Control-Allow-Headers"] = "Authorization, Content-Type"
  response["X-Content-Type-Options"] = "nosniff"
  response["Cache-Control"] = "no-store"
  response["Allow"] = "GET, HEAD, POST, PATCH, DELETE, OPTIONS"
  client_ip = request.peeraddr ? request.peeraddr[3] : "unknown"
  status, headers, body = app.call(request.request_method, request.path, request.header.transform_values(&:first), request.body, client_ip)
  response.status = status
  headers.each { |key, value| response[key] = value }
  response.body = body
end)
server.mount("/", api_handler)

trap("INT") { server.shutdown }
trap("TERM") { server.shutdown }
warn("OneAsk API listening at http://#{host}:#{port}")
sweeper = Thread.new do
  loop do
    sleep sweep_interval
    begin
      generated = app.generate_due_follow_ups
      warn("Generated #{generated} overdue follow-up draft(s).") if generated.positive?
    rescue StandardError => error
      warn("OneAsk follow-up sweeper failed: #{error.class}: #{error.message}")
    end
  end
end
begin
  server.start
ensure
  sweeper.kill
  sweeper.join
end
