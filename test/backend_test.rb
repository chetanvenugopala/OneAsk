require "json"
require "minitest/autorun"
require "sqlite3"
require "tmpdir"
require "webrick"
require_relative "../backend/oneask"
require_relative "../backend/http_server"
require_relative "../backend/postgres_database"
require_relative "../backend/vercel_handler"

class OneAskBackendTest < Minitest::Test
  ADMIN = "test-admin-token-that-is-long-enough-for-a-real-secret"
  SOURCE = "We need a booking website for our bakery."

  def setup
    @directory = Dir.mktmpdir("oneask-test")
    @db_path = File.join(@directory, "test.sqlite3")
    @app = OneAsk::App.new(
      db_path: @db_path,
      admin_token: ADMIN,
      public_app_url: "http://localhost:5173",
      extractor: ->(_source) {
        [{ "key" => "purpose", "value" => "Booking website", "quote" => SOURCE, "status" => "confirmed" }]
      }
    )
  end

  def teardown
    FileUtils.remove_entry(@directory) if @directory && File.exist?(@directory)
  end

  def request(method, path, data: nil, authenticated: true)
    headers = authenticated ? { "Authorization" => "Bearer #{ADMIN}" } : {}
    body = data.nil? ? nil : JSON.generate(data)
    @app.call(method, path, headers, body)
  end

  def json_response(result)
    [result[0], JSON.parse(result[2])]
  end

  def create_brief
    status, payload = json_response(request("POST", "/api/briefs", data: { source_text: SOURCE }))
    assert_equal 201, status
    payload.fetch("brief")
  end

  def create_share_token(brief_id)
    status, payload = json_response(request("POST", "/api/briefs/#{brief_id}/share-link"))
    assert_equal 201, status
    payload.fetch("token")
  end

  def test_health_is_public_and_developer_routes_require_a_token
    assert_equal 200, request("GET", "/api/health")[0]
    status, payload = json_response(request("GET", "/api/briefs", authenticated: false))
    assert_equal 401, status
    assert_equal "unauthorized", payload.dig("error", "code")
  end

  def test_rate_limiter_bounds_client_state_and_prunes_expired_buckets
    limiter = OneAsk::RateLimiter.new(
      max_requests: 2,
      window_seconds: 10,
      max_clients: 2,
      cleanup_interval: 5
    )

    assert_equal [true, 0], limiter.allow?("192.0.2.1", 0)
    assert_equal [true, 0], limiter.allow?("192.0.2.2", 0)
    assert_equal [false, 10], limiter.allow?("192.0.2.3", 1)
    assert_equal [true, 0], limiter.allow?("192.0.2.3", 11)
  end

  def test_brief_listing_uses_cursor_pagination_without_skipping_ties
    3.times { create_brief }

    first_status, first = json_response(request("GET", "/api/briefs?limit=2"))
    second_status, second = json_response(request("GET", "/api/briefs?limit=2&cursor=#{first.fetch('next_cursor')}"))

    assert_equal 200, first_status
    assert_equal 200, second_status
    assert_equal 2, first.fetch("briefs").length
    assert_equal 1, second.fetch("briefs").length
    assert_nil second["next_cursor"]
    ids = first.fetch("briefs").concat(second.fetch("briefs")).map { |brief| brief.fetch("id") }
    assert_equal 3, ids.uniq.length
  end

  def test_brief_listing_rejects_invalid_pagination
    status, payload = json_response(request("GET", "/api/briefs?limit=1000"))

    assert_equal 400, status
    assert_equal "invalid_pagination", payload.dig("error", "code")

    status, payload = json_response(request("GET", "/api/briefs?cursor=bad"))
    assert_equal 400, status
    assert_equal "invalid_cursor", payload.dig("error", "code")
  end

  def test_schema_migration_is_versioned_and_idempotent
    brief = create_brief
    OneAsk::App.new(db_path: @db_path, admin_token: ADMIN)
    db = SQLite3::Database.new(@db_path)

    assert_equal 2, db.get_first_value("PRAGMA user_version")
    assert_equal 1, db.get_first_value("SELECT COUNT(*) FROM briefs WHERE id = ?", [brief.fetch("id")])
  ensure
    db&.close
  end

  def test_postgres_adapter_converts_sqlite_placeholders_to_bound_parameters
    connection = Class.new do
      attr_reader :statement, :params

      def exec_params(statement, params)
        @statement = statement
        @params = params
        [{ "value" => "stored" }]
      end
    end.new
    db = OneAsk::PostgresDatabase.new(connection: connection)

    result = db.execute("SELECT value FROM items WHERE id = ? AND label = ?", ["brief-1", "client"])

    assert_equal "SELECT value FROM items WHERE id = $1 AND label = $2", connection.statement
    assert_equal ["brief-1", "client"], connection.params
    assert_equal "stored", result.first.fetch("value")
  end

  def test_vercel_handler_adapts_requests_to_the_public_brief_api
    handler = OneAsk::VercelHandler.build("/api/public/briefs", app: @app)
    request = Struct.new(:request_method, :header, :body).new(
      "POST",
      { "content-type" => ["application/json"], "x-forwarded-for" => ["198.51.100.22"] },
      JSON.generate(source_text: SOURCE)
    )
    response = Struct.new(:status, :headers, :body) do
      def []=(key, value)
        headers[key] = value
      end
    end.new(nil, {}, nil)

    handler.call(request, response)
    payload = JSON.parse(response.body)

    assert_equal 201, response.status
    assert_equal SOURCE, payload.dig("brief", "source_text")
    assert_equal 7, payload.fetch("deliverables").length
    assert_equal "application/json; charset=utf-8", response.headers["Content-Type"]
  end

  def test_vercel_dynamic_client_link_handler_uses_request_path
    status, created = json_response(@app.call(
      "POST", "/api/public/briefs", {},
      JSON.generate(source_text: SOURCE), "127.0.0.1"
    ))
    assert_equal 201, status

    handler = OneAsk::VercelHandler.build(app: @app)
    request = Struct.new(:request_method, :header, :body, :path).new(
      "GET", {}, nil, "/api/client-links/#{created.fetch('client_token')}"
    )
    response = Struct.new(:status, :headers, :body) do
      def []=(key, value)
        headers[key] = value
      end
    end.new(nil, {}, nil)

    handler.call(request, response)
    payload = JSON.parse(response.body)
    assert_equal 200, response.status
    assert_equal "audience", payload.dig("question", "key")
  end

  def test_public_brief_creates_a_client_questionnaire_link
    status, payload = json_response(@app.call(
      "POST", "/api/public/briefs", {},
      JSON.generate(source_text: SOURCE), "127.0.0.1"
    ))

    assert_equal 201, status
    assert_match(/\A[A-Za-z0-9_-]{40,}\z/, payload.fetch("client_token"))
    assert_match(%r{\Ahttp://localhost:5173/\?client_token=}, payload.fetch("client_url"))
    client_status, client_view = json_response(request("GET", "/api/client-links/#{payload.fetch('client_token')}"))
    assert_equal 200, client_status
    assert_equal "audience", client_view.dig("question", "key")
  end

  def test_fast_brief_mode_uses_local_rules_and_rejects_unknown_modes
    status, payload = json_response(@app.call(
      "POST", "/api/public/briefs", {},
      JSON.generate(source_text: "We need an online store.", mode: "fast"), "127.0.0.1"
    ))
    assert_equal 201, status
    assert_equal "confirmed", payload.dig("brief", "items").find { |item| item["key"] == "purpose" }["status"]

    status, payload = json_response(@app.call(
      "POST", "/api/public/briefs", {},
      JSON.generate(source_text: SOURCE, mode: "unlimited"), "127.0.0.2"
    ))
    assert_equal 422, status
    assert_equal "validation_error", payload.dig("error", "code")
  end

  def test_brief_creation_applies_validated_reusable_question_overrides
    status, payload = json_response(request("POST", "/api/briefs", data: {
      source_text: SOURCE,
      question_overrides: { audience: "Which customers should this site prioritize?" }
    }))
    assert_equal 201, status
    audience = payload.dig("brief", "items").find { |item| item["key"] == "audience" }
    assert_equal "Which customers should this site prioritize?", audience["question"]
    assert_equal 95, audience["rank"]

    status, invalid = json_response(request("POST", "/api/briefs", data: {
      source_text: SOURCE,
      question_overrides: { unknown: "A question" }
    }))
    assert_equal 422, status
    assert_equal "validation_error", invalid.dig("error", "code")
  end

  def test_public_brief_creation_extracts_without_admin_credentials
    status, payload = json_response(@app.call(
      "POST", "/api/public/briefs", {},
      JSON.generate(source_text: SOURCE), "127.0.0.1"
    ))

    assert_equal 201, status
    assert_equal "confirmed", payload.dig("brief", "items").find { |item| item["key"] == "purpose" }["status"]
    assert_equal SOURCE, payload.dig("brief", "source_text")
    assert_equal 7, payload.fetch("deliverables").length
    assert_equal "Approved project requirements", payload.dig("deliverables", 0, "title")
    assert_equal 401, request("GET", "/api/briefs", authenticated: false)[0]
  end

  def test_public_brief_marks_may_need_language_as_an_assumption
    app = OneAsk::App.new(
      db_path: File.join(@directory, "local.sqlite3"),
      admin_token: ADMIN
    )
    status, payload = json_response(app.call(
      "POST", "/api/public/briefs", {},
      JSON.generate(source_text: "We may need Shopify."), "127.0.0.1"
    ))

    integration = payload.dig("brief", "items").find { |item| item["key"] == "integrations" }
    assert_equal 201, status
    assert_equal "assumption", integration["status"]
  end

  def test_public_brief_creation_is_rate_limited_per_client_address
    5.times do
      status, = @app.call(
        "POST", "/api/public/briefs", {},
        JSON.generate(source_text: SOURCE), "192.0.2.10"
      )
      assert_equal 201, status
    end

    status, payload = json_response(@app.call(
      "POST", "/api/public/briefs", {},
      JSON.generate(source_text: SOURCE), "192.0.2.10"
    ))

    assert_equal 429, status
    assert_equal "public_brief_rate_limited", payload.dig("error", "code")
    assert_equal 201, @app.call(
      "POST", "/api/public/briefs", {},
      JSON.generate(source_text: SOURCE), "192.0.2.11"
    )[0]
  end

  def test_http_server_rejects_oversized_bodies_while_reading_them
    server = OneAsk::HTTPServer.new(
      BindAddress: "127.0.0.1",
      Port: 0,
      AccessLog: [],
      Logger: WEBrick::Log.new(File::NULL, WEBrick::Log::FATAL)
    )
    dispatched = false
    server.mount_proc("/") { |_request, _response| dispatched = true }
    thread = Thread.new { server.start }
    sleep 0.05
    port = server.listeners.first.addr[1]
    request = Net::HTTP::Post.new("/api/briefs")
    request.body = JSON.generate(source_text: "x" * OneAsk::App::MAX_BODY_BYTES)

    response = Net::HTTP.start("127.0.0.1", port) { |http| http.request(request) }

    assert_equal "413", response.code
    refute dispatched
  ensure
    server&.shutdown
    thread&.join
  end

  def test_brief_creation_rejects_empty_source
    status, payload = json_response(request("POST", "/api/briefs", data: { source_text: "  " }))
    assert_equal 422, status
    assert_equal "validation_error", payload.dig("error", "code")
  end

  def test_brief_creation_rejects_non_string_source
    status, payload = json_response(request("POST", "/api/briefs", data: { source_text: { text: SOURCE } }))

    assert_equal 422, status
    assert_equal "validation_error", payload.dig("error", "code")
    assert_equal "source_text must be a string.", payload.dig("error", "message")
  end

  def test_brief_creation_reports_missing_source
    status, payload = json_response(request("POST", "/api/briefs", data: {}))

    assert_equal 422, status
    assert_equal "source_text is required.", payload.dig("error", "message")
  end

  def test_database_file_is_owner_only
    assert_equal 0o600, File.stat(@db_path).mode & 0o777
  end

  def test_brief_marks_only_verbatim_evidence_confirmed
    brief = create_brief
    purpose = brief.fetch("items").find { |item| item["key"] == "purpose" }
    audience = brief.fetch("items").find { |item| item["key"] == "audience" }
    assert_equal "confirmed", purpose["status"]
    assert_equal SOURCE, purpose["evidence_quote"]
    assert_equal "missing", audience["status"]
    assert_equal "audience", brief.dig("next_question", "key")

    status, payload = json_response(request("PATCH", "/api/briefs/#{brief['id']}/items/audience", data: {
      status: "confirmed", value: "Local families", evidence_quote: "fabricated quote"
    }))
    assert_equal 422, status
    assert_equal "evidence_required", payload.dig("error", "code")
  end

  def test_invalid_extraction_quote_leaves_item_missing
    app = OneAsk::App.new(
      db_path: File.join(@directory, "untrusted.sqlite3"),
      admin_token: ADMIN,
      extractor: ->(_source) {
        [{ "key" => "purpose", "value" => "Online ordering", "quote" => "invented client quote", "status" => "confirmed" }]
      }
    )
    status, payload = json_response(app.call(
      "POST", "/api/briefs", { "Authorization" => "Bearer #{ADMIN}" },
      JSON.generate(source_text: SOURCE)
    ))
    assert_equal 201, status
    purpose = payload.dig("brief", "items").find { |item| item["key"] == "purpose" }
    assert_equal "missing", purpose["status"]
    assert_nil purpose["evidence_quote"]
  end

  def test_invalid_extraction_field_types_leave_item_missing
    app = OneAsk::App.new(
      db_path: File.join(@directory, "malformed-fact.sqlite3"),
      admin_token: ADMIN,
      extractor: ->(_source) {
        [{ "key" => "purpose", "value" => { "unexpected" => "object" }, "quote" => SOURCE, "status" => "confirmed" }]
      }
    )

    status, payload = json_response(app.call(
      "POST", "/api/briefs", { "Authorization" => "Bearer #{ADMIN}" },
      JSON.generate(source_text: SOURCE)
    ))

    assert_equal 201, status
    purpose = payload.dig("brief", "items").find { |item| item["key"] == "purpose" }
    assert_equal "missing", purpose["status"]
    assert_nil purpose["value"]
    assert_nil purpose["evidence_quote"]
  end

  def test_local_extraction_processes_common_brief_details_without_provider
    source = [
      "We run a bakery and need an online store with checkout.",
      "Our audience may be local families, but we have not decided.",
      "The site needs Home, About, and Menu pages.",
      "Visitors should book cake tastings.",
      "We will provide photos and text.",
      "We have a logo and brand colors.",
      "Our domain is ready; hosting is not.",
      "Launch in six weeks.",
      "Connect Stripe and Mailchimp.",
      "Our budget is $4,000 USD.",
      "We will update the site ourselves."
    ].join(" ")
    previous_api_key = ENV.delete("OPENAI_API_KEY")
    app = OneAsk::App.new(db_path: File.join(@directory, "local.sqlite3"), admin_token: ADMIN)

    status, payload = json_response(app.call(
      "POST", "/api/briefs", { "Authorization" => "Bearer #{ADMIN}" },
      JSON.generate(source_text: source)
    ))

    assert_equal 201, status
    items = payload.dig("brief", "items").each_with_object({}) { |item, by_key| by_key[item["key"]] = item }
    assert_equal OneAsk::CHECKLIST.map { |item| item[:key] }.sort, items.keys.sort
    OneAsk::CHECKLIST.each do |entry|
      item = items.fetch(entry[:key])
      refute_equal "missing", item["status"], "#{entry[:key]} should be extracted"
      assert_includes source, item.fetch("evidence_quote")
    end
    assert_equal "assumption", items.fetch("audience")["status"]
    assert_equal "confirmed", items.fetch("purpose")["status"]
    assert_equal "Visitors should book cake tastings.", items.fetch("features")["evidence_quote"]
    assert_equal "Launch in six weeks.", items.fetch("timeline")["evidence_quote"]
  ensure
    previous_api_key.nil? ? ENV.delete("OPENAI_API_KEY") : ENV["OPENAI_API_KEY"] = previous_api_key
  end

  def test_local_extraction_does_not_confirm_questions_or_negated_features
    previous_api_key = ENV.delete("OPENAI_API_KEY")
    app = OneAsk::App.new(db_path: File.join(@directory, "questions.sqlite3"), admin_token: ADMIN)
    headers = { "Authorization" => "Bearer #{ADMIN}" }
    status, _headers, response = app.call(
      "POST", "/api/briefs", headers,
      JSON.generate(source_text: "Should we add online payments?")
    )
    assert_equal 201, status
    features = JSON.parse(response).dig("brief", "items").find { |item| item["key"] == "features" }
    assert_equal "missing", features["status"]

    status, _headers, response = app.call(
      "POST", "/api/briefs", headers,
      JSON.generate(source_text: "We do not need online payments.")
    )
    assert_equal 201, status
    features = JSON.parse(response).dig("brief", "items").find { |item| item["key"] == "features" }
    assert_equal "assumption", features["status"]
    assert_equal "We do not need online payments.", features["evidence_quote"]
  ensure
    previous_api_key.nil? ? ENV.delete("OPENAI_API_KEY") : ENV["OPENAI_API_KEY"] = previous_api_key
  end

  def test_natural_language_uncertainty_answers_become_assumptions
    brief = create_brief
    token = create_share_token(brief["id"])

    status, payload = json_response(request("POST", "/api/client-links/#{token}/answers", data: {
      key: "audience", answer: "I'm not sure who the audience is yet."
    }))

    assert_equal 200, status
    assert_equal ["audience"], payload.dig("client_view", "pending_approvals").map { |item| item["key"] }
    item = payload.dig("client_view", "pending_approvals").first
    assert_equal "I'm not sure who the audience is yet.", item["value"]
    db = SQLite3::Database.new(@db_path)
    assert_equal 1, db.get_first_value("SELECT not_sure FROM answers WHERE brief_id = ? AND item_key = ?", [brief["id"], "audience"])
  ensure
    db&.close
  end

  def test_item_update_rolls_back_if_brief_metadata_update_fails
    brief = create_brief
    original_updated_at = brief["updated_at"]
    db = SQLite3::Database.new(@db_path)
    db.execute("CREATE TRIGGER fail_brief_timestamp BEFORE UPDATE OF updated_at ON briefs BEGIN SELECT RAISE(ABORT, 'simulated failure'); END")
    db.close

    status, payload = json_response(request("PATCH", "/api/briefs/#{brief['id']}/items/purpose", data: {
      status: "missing"
    }))

    assert_equal 500, status
    assert_equal "internal_error", payload.dig("error", "code")
    updated = json_response(request("GET", "/api/briefs/#{brief['id']}"))[1].fetch("brief")
    purpose = updated.fetch("items").find { |item| item["key"] == "purpose" }
    assert_equal "confirmed", purpose["status"]
    assert_equal original_updated_at, updated["updated_at"]
  ensure
    db&.close unless db&.closed?
  end

  def test_configured_llm_extraction_uses_provider_and_keeps_exact_quote
    server = WEBrick::HTTPServer.new(
      BindAddress: "127.0.0.1",
      Port: 0,
      AccessLog: [],
      Logger: WEBrick::Log.new(File::NULL, WEBrick::Log::FATAL)
    )
    received = Queue.new
    content = JSON.generate(facts: [
      { key: "purpose", value: "Booking website", quote: "booking website", status: "confirmed" }
    ])
    server.mount_proc("/v1/chat/completions") do |request, response|
      received << [request["Authorization"], JSON.parse(request.body)]
      response["Content-Type"] = "application/json"
      response.body = JSON.generate(choices: [{ message: { content: content } }])
    end
    thread = Thread.new { server.start }
    sleep 0.05
    port = server.listeners.first.addr[1]
    previous = {
      "OPENAI_API_KEY" => ENV["OPENAI_API_KEY"],
      "OPENAI_BASE_URL" => ENV["OPENAI_BASE_URL"],
      "OPENAI_MODEL" => ENV["OPENAI_MODEL"]
    }
    ENV["OPENAI_API_KEY"] = "test-provider-key"
    ENV["OPENAI_BASE_URL"] = "http://127.0.0.1:#{port}/v1"
    ENV["OPENAI_MODEL"] = "test-model"
    app = OneAsk::App.new(db_path: File.join(@directory, "llm.sqlite3"), admin_token: ADMIN)
    status, payload = json_response(app.call(
      "POST", "/api/briefs", { "Authorization" => "Bearer #{ADMIN}" },
      JSON.generate(source_text: SOURCE)
    ))
    assert_equal 201, status
    purpose = payload.dig("brief", "items").find { |item| item["key"] == "purpose" }
    assert_equal "confirmed", purpose["status"]
    assert_equal "booking website", purpose["evidence_quote"]
    authorization, request_body = received.pop
    assert_equal "Bearer test-provider-key", authorization
    assert_equal "test-model", request_body["model"]
    assert_includes request_body.dig("messages", 1, "content"), SOURCE
  ensure
    previous&.each { |key, value| value.nil? ? ENV.delete(key) : ENV[key] = value }
    server&.shutdown
    thread&.join
  end

  def test_ai_requests_mask_contact_and_payment_details_then_restore_original_evidence
    server = WEBrick::HTTPServer.new(
      BindAddress: "127.0.0.1",
      Port: 0,
      AccessLog: [],
      Logger: WEBrick::Log.new(File::NULL, WEBrick::Log::FATAL)
    )
    received = Queue.new
    server.mount_proc("/v1/chat/completions") do |request, response|
      user_text = JSON.parse(request.body).dig("messages", 1, "content")
      received << user_text
      content = if JSON.parse(request.body).dig("messages", 0, "content").include?("Extract only facts")
                  JSON.generate(facts: [{ key: "purpose", value: "Booking website", quote: user_text, status: "confirmed" }])
                else
                  JSON.generate(goal: user_text, context: "", requirements: [], output_format: "", open_questions: [])
                end
      response["Content-Type"] = "application/json"
      response.body = JSON.generate(choices: [{ message: { content: content } }])
    end
    thread = Thread.new { server.start }
    sleep 0.05
    port = server.listeners.first.addr[1]
    previous = {
      "OPENAI_API_KEY" => ENV["OPENAI_API_KEY"],
      "OPENAI_BASE_URL" => ENV["OPENAI_BASE_URL"]
    }
    ENV["OPENAI_API_KEY"] = "test-provider-key"
    ENV["OPENAI_BASE_URL"] = "http://127.0.0.1:#{port}/v1"
    app = OneAsk::App.new(db_path: File.join(@directory, "masked-ai.sqlite3"), admin_token: ADMIN)
    private_source = "Build a booking website. Email chetan@example.com, call +91 98765 43210, or use chetan@upi."

    status, created = json_response(app.call(
      "POST", "/api/briefs", { "Authorization" => "Bearer #{ADMIN}" },
      JSON.generate(source_text: private_source)
    ))
    assert_equal 201, status
    purpose = created.dig("brief", "items").find { |item| item["key"] == "purpose" }
    assert_equal "confirmed", purpose["status"]
    assert_equal private_source, purpose["evidence_quote"]

    refine_status, refined = json_response(app.call("POST", "/api/refine", {}, JSON.generate(prompt: private_source)))
    assert_equal 200, refine_status
    assert_equal private_source, refined.dig("result", "goal")

    2.times do
      ai_text = received.pop
      refute_includes ai_text, "chetan@example.com"
      refute_includes ai_text, "+91 98765 43210"
      refute_includes ai_text, "chetan@upi"
      assert_includes ai_text, OneAsk::PRIVATE_TOKEN_PREFIX
    end
  ensure
    previous&.each { |key, value| value.nil? ? ENV.delete(key) : ENV[key] = value }
    server&.shutdown
    thread&.join
  end

  def test_invalid_extraction_json_fails_without_creating_a_brief
    server = WEBrick::HTTPServer.new(
      BindAddress: "127.0.0.1",
      Port: 0,
      AccessLog: [],
      Logger: WEBrick::Log.new(File::NULL, WEBrick::Log::FATAL)
    )
    server.mount_proc("/v1/chat/completions") do |_request, response|
      response["Content-Type"] = "application/json"
      response.body = JSON.generate(choices: [{ message: { content: "not-json" } }])
    end
    thread = Thread.new { server.start }
    sleep 0.05
    port = server.listeners.first.addr[1]
    previous = {
      "OPENAI_API_KEY" => ENV["OPENAI_API_KEY"],
      "OPENAI_BASE_URL" => ENV["OPENAI_BASE_URL"],
      "OPENAI_MODEL" => ENV["OPENAI_MODEL"]
    }
    ENV["OPENAI_API_KEY"] = "test-provider-key"
    ENV["OPENAI_BASE_URL"] = "http://127.0.0.1:#{port}/v1"
    app = OneAsk::App.new(db_path: File.join(@directory, "invalid-extraction.sqlite3"), admin_token: ADMIN)

    status, payload = json_response(app.call(
      "POST", "/api/briefs", { "Authorization" => "Bearer #{ADMIN}" },
      JSON.generate(source_text: SOURCE)
    ))
    db = SQLite3::Database.new(File.join(@directory, "invalid-extraction.sqlite3"))

    assert_equal 502, status
    assert_equal "extraction_failed", payload.dig("error", "code")
    assert_equal 0, db.get_first_value("SELECT COUNT(*) FROM briefs")
  ensure
    db&.close
    previous&.each { |key, value| value.nil? ? ENV.delete(key) : ENV[key] = value }
    server&.shutdown
    thread&.join
  end

  def test_configured_remote_http_extraction_endpoint_is_rejected
    previous = {
      "OPENAI_API_KEY" => ENV["OPENAI_API_KEY"],
      "OPENAI_BASE_URL" => ENV["OPENAI_BASE_URL"]
    }
    ENV["OPENAI_API_KEY"] = "test-provider-key"
    ENV["OPENAI_BASE_URL"] = "http://api.example.test/v1"
    app = OneAsk::App.new(db_path: File.join(@directory, "http-provider.sqlite3"), admin_token: ADMIN)

    status, payload = json_response(app.call(
      "POST", "/api/briefs", { "Authorization" => "Bearer #{ADMIN}" },
      JSON.generate(source_text: SOURCE)
    ))

    assert_equal 503, status
    assert_equal "extraction_configuration_error", payload.dig("error", "code")
  ensure
    previous&.each { |key, value| value.nil? ? ENV.delete(key) : ENV[key] = value }
  end

  def test_share_token_is_hashed_and_answers_advance_one_question_at_a_time
    brief = create_brief
    token = create_share_token(brief["id"])
    db = SQLite3::Database.new(@db_path)
    stored_hash = db.get_first_value("SELECT token_hash FROM share_links WHERE brief_id = ?", [brief["id"]])
    db.close
    refute_equal token, stored_hash

    status, view = json_response(request("GET", "/api/client-links/#{token}"))
    assert_equal 200, status
    assert_equal "audience", view.dig("question", "key")

    status, answer = json_response(request("POST", "/api/client-links/#{token}/answers", data: {
      key: "audience", answer: "Not sure"
    }))
    assert_equal 200, status
    assert_equal ["audience"], answer.dig("client_view", "pending_approvals").map { |item| item["key"] }
    assert_equal "pages", answer.dig("client_view", "question", "key")

    status, rejected = json_response(request("PATCH", "/api/briefs/#{brief['id']}/items/audience", data: {
      status: "assumption", value: "Not sure", approved: true
    }))
    assert_equal 422, status
    assert_equal "validation_error", rejected.dig("error", "code")

    status, rejected = json_response(request("PATCH", "/api/briefs/#{brief['id']}/items/audience", data: {
      status: "confirmed", value: "Not sure", evidence_quote: "Not sure"
    }))
    assert_equal 422, status
    assert_equal "uncertain_evidence", rejected.dig("error", "code")

    status, approval = json_response(request("POST", "/api/client-links/#{token}/approvals", data: {
      key: "audience", correction: "Local families interested in custom cakes"
    }))
    assert_equal 200, status
    assert_equal true, approval["corrected"]
    assert_equal "Local families interested in custom cakes", approval.dig("client_view", "pending_approvals", 0, "value")
    assert_equal "pages", approval.dig("client_view", "question", "key")

    status, approval = json_response(request("POST", "/api/client-links/#{token}/approvals", data: {
      key: "audience", approved: true
    }))
    assert_equal 200, status
    assert_empty approval.dig("client_view", "pending_approvals")

    status, reviewed = json_response(request("PATCH", "/api/briefs/#{brief['id']}/items/audience", data: {
      reviewed: true
    }))
    assert_equal 200, status
    assert_equal true, reviewed.dig("item", "approved")
    assert_nil reviewed.dig("item", "evidence_quote")
  end

  def test_brief_versions_keep_before_and_after_client_answer_snapshots
    brief = create_brief
    token = create_share_token(brief["id"])

    initial_status, initial = json_response(request("GET", "/api/briefs/#{brief['id']}/versions"))
    assert_equal 200, initial_status
    assert_equal 1, initial.fetch("versions").length
    assert_equal "brief_created", initial.dig("versions", 0, "action")
    assert_nil initial.dig("versions", 0, "before")
    assert_equal 1, initial.dig("versions", 0, "version")

    answer_status, = json_response(request("POST", "/api/client-links/#{token}/answers", data: {
      key: "audience", answer: "Local families"
    }))
    assert_equal 200, answer_status

    history_status, history = json_response(request("GET", "/api/briefs/#{brief['id']}/versions"))
    assert_equal 200, history_status
    answer_version = history.fetch("versions").last
    assert_equal 2, answer_version.fetch("version")
    assert_equal "client_answered", answer_version.fetch("action")
    assert_equal "client", answer_version.fetch("actor")
    assert_equal "missing", answer_version.dig("before", "items").find { |item| item["key"] == "audience" }.fetch("status")
    assert_equal "confirmed", answer_version.dig("after", "items").find { |item| item["key"] == "audience" }.fetch("status")
  end

  def test_answer_cannot_skip_the_current_highest_priority_gap
    brief = create_brief
    token = create_share_token(brief["id"])
    status, payload = json_response(request("POST", "/api/client-links/#{token}/answers", data: {
      key: "pages", answer: "Home and contact"
    }))
    assert_equal 409, status
    assert_equal "not_current_question", payload.dig("error", "code")
  end

  def test_client_answer_rejects_non_string_values
    brief = create_brief
    token = create_share_token(brief["id"])
    status, payload = json_response(request("POST", "/api/client-links/#{token}/answers", data: {
      key: "audience", answer: { answer: "Local families" }
    }))

    assert_equal 422, status
    assert_equal "validation_error", payload.dig("error", "code")
    assert_equal "answer must be a string.", payload.dig("error", "message")
  end

  def test_client_answer_reports_missing_answer
    brief = create_brief
    token = create_share_token(brief["id"])
    status, payload = json_response(request("POST", "/api/client-links/#{token}/answers", data: {
      key: "audience"
    }))

    assert_equal 422, status
    assert_equal "answer is required.", payload.dig("error", "message")
  end

  def test_client_link_routes_share_the_public_rate_limit
    app = OneAsk::App.new(
      db_path: File.join(@directory, "rate-limited-client.sqlite3"),
      admin_token: ADMIN,
      extractor: ->(_source) { [] },
      rate_limiter: OneAsk::RateLimiter.new(max_requests: 1, window_seconds: 60)
    )
    headers = { "Authorization" => "Bearer #{ADMIN}" }
    status, payload = json_response(app.call(
      "POST", "/api/briefs", headers, JSON.generate(source_text: SOURCE)
    ))
    assert_equal 201, status
    brief_id = payload.dig("brief", "id")
    _, link = json_response(app.call("POST", "/api/briefs/#{brief_id}/share-link", headers))
    token = link.fetch("token")

    assert_equal 200, app.call("GET", "/api/client-links/#{token}", {}, nil, "198.51.100.40")[0]
    limited_status, limited_headers, limited_body =
      app.call("GET", "/api/client-links/#{token}", {}, nil, "198.51.100.40")

    assert_equal 429, limited_status
    assert_operator limited_headers["Retry-After"].to_i, :>=, 1
    assert_equal "rate_limited", JSON.parse(limited_body).dig("error", "code")
  end

  def test_no_reply_sweeper_creates_one_draft_for_the_overdue_current_question
    brief = create_brief
    token = create_share_token(brief["id"])
    status, view = json_response(request("GET", "/api/client-links/#{token}"))
    assert_equal 200, status
    assert_equal "audience", view.dig("question", "key")

    previous_delay = ENV["ONEASK_FOLLOW_UP_AFTER_HOURS"]
    ENV["ONEASK_FOLLOW_UP_AFTER_HOURS"] = "72"
    db = SQLite3::Database.new(@db_path)
    db.execute("UPDATE question_prompts SET first_shown_at = ? WHERE brief_id = ? AND item_key = ?",
               [(Time.now.utc - 73 * 3_600).iso8601, brief["id"], "audience"])
    db.close

    assert_equal 1, @app.generate_due_follow_ups
    assert_equal 0, @app.generate_due_follow_ups
    status, payload = json_response(request("GET", "/api/briefs/#{brief['id']}/follow-ups"))
    assert_equal 200, status
    assert_equal 1, payload.fetch("follow_ups").length
    assert_equal "audience", payload.dig("follow_ups", 0, "item_key")
    assert_includes payload.dig("follow_ups", 0, "draft"), "To unblock target audience"
  ensure
    db&.close unless db&.closed?
    previous_delay.nil? ? ENV.delete("ONEASK_FOLLOW_UP_AFTER_HOURS") : ENV["ONEASK_FOLLOW_UP_AFTER_HOURS"] = previous_delay
  end

  def test_concurrent_client_answers_do_not_skip_a_question
    brief = create_brief
    token = create_share_token(brief["id"])
    ready = Queue.new
    release = Queue.new
    threads = 2.times.map do
      Thread.new do
        ready << true
        release.pop
        request("POST", "/api/client-links/#{token}/answers", data: {
          key: "audience", answer: "Local families"
        })[0]
      end
    end
    2.times { ready.pop }
    2.times { release << true }
    assert_equal [200, 409], threads.map(&:value).sort
  end

  def test_client_answer_can_be_used_as_evidence_in_developer_review
    brief = create_brief
    token = create_share_token(brief["id"])
    status, = json_response(request("POST", "/api/client-links/#{token}/answers", data: {
      key: "audience", answer: "Local families"
    }))
    assert_equal 200, status

    status, payload = json_response(request("PATCH", "/api/briefs/#{brief['id']}/items/audience", data: {
      status: "confirmed", value: "Local families", evidence_quote: "Local families"
    }))
    assert_equal 200, status
    assert_equal "Local families", payload.dig("item", "evidence_quote")
  end

  def test_client_answer_cannot_be_reused_as_evidence_for_another_item
    brief = create_brief
    token = create_share_token(brief["id"])
    status, = json_response(request("POST", "/api/client-links/#{token}/answers", data: {
      key: "audience", answer: "Local families"
    }))
    assert_equal 200, status

    status, payload = json_response(request("PATCH", "/api/briefs/#{brief['id']}/items/pages", data: {
      status: "confirmed", value: "Local families", evidence_quote: "Local families"
    }))
    assert_equal 422, status
    assert_equal "evidence_required", payload.dig("error", "code")
  end

  def test_follow_up_and_pdf_export_are_available
    brief = create_brief
    status, follow_up = json_response(request("POST", "/api/briefs/#{brief['id']}/follow-up"))
    assert_equal 201, status
    assert_includes follow_up.fetch("draft"), "audience"

    pdf_status, headers, pdf = request("GET", "/api/briefs/#{brief['id']}/export.pdf")
    assert_equal 409, pdf_status
    assert_equal "application/json; charset=utf-8", headers["Content-Type"]
    assert_equal "brief_not_approved", JSON.parse(pdf).dig("error", "code")
  end

  def test_final_approval_requires_all_items_reviewed_before_pdf_export
    facts = OneAsk::CHECKLIST.map do |item|
      { "key" => item[:key], "value" => item[:label], "quote" => SOURCE, "status" => "confirmed" }
    end
    app = OneAsk::App.new(
      db_path: File.join(@directory, "approval.sqlite3"),
      admin_token: ADMIN,
      extractor: ->(_source) { facts }
    )
    call = ->(method, path, body=nil) {
      app.call(method, path, { "Authorization" => "Bearer #{ADMIN}" }, body && JSON.generate(body))
    }
    status, payload = json_response(call.call("POST", "/api/briefs", { source_text: SOURCE }))
    assert_equal 201, status
    brief = payload.fetch("brief")
    assert_equal "ready_for_review", brief["status"]

    approval_status, approval_error = json_response(call.call("POST", "/api/briefs/#{brief['id']}/approve"))
    assert_equal 409, approval_status
    assert_equal "items_unreviewed", approval_error.dig("error", "code")

    OneAsk::CHECKLIST.each do |item|
      status, = json_response(call.call(
        "PATCH", "/api/briefs/#{brief['id']}/items/#{item[:key]}", { reviewed: true }
      ))
      assert_equal 200, status
    end
    status, ready = json_response(call.call("POST", "/api/briefs/#{brief['id']}/approve"))
    assert_equal 200, status
    assert_equal "approved", ready.dig("brief", "status")
    pdf_status, pdf_headers, pdf = call.call("GET", "/api/briefs/#{brief['id']}/export.pdf")
    assert_equal 200, pdf_status
    assert_equal "application/pdf", pdf_headers["Content-Type"]
    assert pdf.start_with?("%PDF-1.4")
    assert_includes pdf, "%%EOF"
    xref_offset = pdf.match(/startxref\n(\d+)/)[1].to_i
    assert_equal pdf.index("xref\n"), xref_offset
  end

  def test_invalid_or_revoked_client_links_are_not_usable
    brief = create_brief
    token = create_share_token(brief["id"])
    assert_equal 200, request("DELETE", "/api/briefs/#{brief['id']}/share-link")[0]
    status, payload = json_response(request("GET", "/api/client-links/#{token}"))
    assert_equal 404, status
    assert_equal "client_link_not_found", payload.dig("error", "code")
  end

  def test_refine_validates_input_and_rate_limits
    limiter = OneAsk::RateLimiter.new(max_requests: 2, window_seconds: 60)
    app = OneAsk::App.new(
      db_path: File.join(@directory, "refine.sqlite3"),
      admin_token: ADMIN,
      rate_limiter: limiter,
      refiner: ->(text) {
        {
          "goal" => "Launch a clear website brief",
          "context" => text,
          "requirements" => ["Booking flow", "Mobile-friendly layout"],
          "output_format" => "Markdown project brief",
          "open_questions" => ["What is the target budget?"]
        }
      }
    )

    status, payload = json_response(app.call("POST", "/api/refine", {}, JSON.generate(prompt: "   "), "10.0.0.1"))
    assert_equal 422, status
    assert_equal "validation_error", payload.dig("error", "code")

    status, payload = json_response(app.call("POST", "/api/refine", {}, JSON.generate(prompt: SOURCE), "10.0.0.1"))
    assert_equal 200, status
    assert_equal "Launch a clear website brief", payload.dig("result", "goal")
    assert_includes payload.dig("result", "refined_prompt"), "## Goal"
    assert_includes payload.dig("result", "refined_prompt"), "## Open questions"

    # Third request from the same IP hits the rate limit.
    status, headers, body = app.call("POST", "/api/refine", {}, JSON.generate(prompt: SOURCE), "10.0.0.1")
    assert_equal 429, status
    assert headers["Retry-After"].to_i >= 1
    assert_equal "rate_limited", JSON.parse(body).dig("error", "code")
  end

  def test_refine_rejects_oversized_prompt_and_missing_api_key
    previous_key = ENV["OPENAI_API_KEY"]
    ENV.delete("OPENAI_API_KEY")
    app = OneAsk::App.new(db_path: File.join(@directory, "refine-no-key.sqlite3"), admin_token: ADMIN)

    too_long = "a" * (OneAsk::App::MAX_REFINE_CHARS + 1)
    status, payload = json_response(app.call("POST", "/api/refine", {}, JSON.generate(prompt: too_long), "10.0.0.2"))
    assert_equal 422, status
    assert_equal "validation_error", payload.dig("error", "code")

    status, payload = json_response(app.call("POST", "/api/refine", {}, JSON.generate(prompt: SOURCE), "10.0.0.2"))
    assert_equal 503, status
    assert_equal "ai_not_configured", payload.dig("error", "code")
  ensure
    previous_key.nil? ? ENV.delete("OPENAI_API_KEY") : ENV["OPENAI_API_KEY"] = previous_key
  end

  def test_refine_rejects_plain_http_for_non_loopback_ai_hosts
    previous = {
      "OPENAI_API_KEY" => ENV["OPENAI_API_KEY"],
      "OPENAI_BASE_URL" => ENV["OPENAI_BASE_URL"]
    }
    ENV["OPENAI_API_KEY"] = "test-provider-key"
    ENV["OPENAI_BASE_URL"] = "http://example.test/v1"
    app = OneAsk::App.new(db_path: File.join(@directory, "refine-insecure-url.sqlite3"), admin_token: ADMIN)

    status, payload = json_response(app.call("POST", "/api/refine", {}, JSON.generate(prompt: SOURCE), "10.0.0.3"))

    assert_equal 503, status
    assert_equal "ai_configuration_error", payload.dig("error", "code")
    assert_match(/HTTPS/, payload.dig("error", "message"))
  ensure
    previous&.each { |key, value| value.nil? ? ENV.delete(key) : ENV[key] = value }
  end
end
