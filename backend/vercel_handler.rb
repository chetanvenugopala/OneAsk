require "tmpdir"
require_relative "oneask"

module OneAsk
  module VercelHandler
    def self.build(path = nil, app: nil)
      ENV["ONEASK_DB_PATH"] ||= File.join(Dir.tmpdir, "oneask.sqlite3")
      app ||= App.new

      Proc.new do |request, response|
        request_headers = request.header
        forwarded_for = Array(request_headers["x-forwarded-for"]).first.to_s
        client_ip = forwarded_for.split(",").first.to_s.strip
        client_ip = "127.0.0.1" if client_ip.empty?
        status, response_headers, body = app.call(
          request.request_method,
          path || request.path,
          request_headers,
          request.body,
          client_ip
        )
        response.status = status
        response_headers.each { |key, value| response[key] = value }
        response.body = body
      end
    end
  end
end
