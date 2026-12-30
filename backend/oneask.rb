require "json"
require "base64"
require "securerandom"
require "digest"
require "openssl"
require "fileutils"
require "ipaddr"
require "sqlite3"
require "net/http"
require "uri"
require "time"

module OneAsk
  CHECKLIST = [
    { key: "purpose", label: "Website goal", question: "What should the website help your business or organization accomplish?", choices: ["Share information", "Get inquiries", "Sell products", "Take bookings", "Not sure"], rank: 100 },
    { key: "audience", label: "Target audience", question: "Who is the website mainly for?", choices: ["Local customers", "Businesses", "Existing clients", "A general audience", "Not sure"], rank: 95 },
    { key: "pages", label: "Pages and structure", question: "Which pages or sections do you need on the website?", choices: ["Home, About, Services, Contact", "Add a blog or news section", "Add a portfolio or gallery", "Not sure"], rank: 90 },
    { key: "features", label: "Required features", question: "What should visitors be able to do on the website?", choices: ["Send an inquiry", "Book an appointment", "Buy a product", "Sign in to an account", "Not sure"], rank: 85 },
    { key: "content", label: "Text and media", question: "Who will provide the website text, photos, and other content?", choices: ["I will provide everything", "I need help creating it", "Use existing materials", "Not sure"], rank: 75 },
    { key: "brand_assets", label: "Branding", question: "Do you have a logo, brand colors, or design references to use?", choices: ["Yes, I can share them", "I need branding help", "No preference yet", "Not sure"], rank: 70 },
    { key: "domain_hosting", label: "Domain and hosting", question: "Do you already have a domain name and website hosting?", choices: ["Both are ready", "I have a domain only", "I need both", "Not sure"], rank: 65 },
    { key: "timeline", label: "Timeline", question: "When would you like the website to be ready?", choices: ["Within 2 weeks", "Within a month", "I have a specific date", "No fixed deadline", "Not sure"], rank: 60 },
    { key: "integrations", label: "External services", question: "Does the website need to connect to any other tools or services?", choices: ["Email newsletter", "Payments", "Booking or calendar", "Customer-management tool", "No integrations", "Not sure"], rank: 55 },
    { key: "budget", label: "Budget", question: "What budget range should the developer plan around, and which currency should be used?", choices: ["Under 1,000 (currency to confirm)", "1,000–3,000 (currency to confirm)", "3,000–7,500 (currency to confirm)", "7,500+ (currency to confirm)", "Not sure"], rank: 50 },
    { key: "maintenance", label: "Ongoing updates", question: "Who will update and maintain the website after it launches?", choices: ["I will manage it", "The developer should help", "Decide later", "Not sure"], rank: 35 }
  ].freeze

  LOCAL_EXTRACTION_PATTERNS = {
    "purpose" => /\b(?:booking|book|appointment|e-?commerce|online store|sell(?:ing)?|portfolio|showcase|informational|lead generation|generate leads|take bookings|share information)\b/i,
    "audience" => /\b(?:audience|customers?|clients?|users?|families|visitors|patients|students|members|businesses|homeowners|tourists)\b/i,
    "pages" => /\b(?:pages?|sections?|sitemap|home page|about us|landing page|gallery|portfolio page|contact page)\b/i,
    "features" => /\b(?:feature|book(?:ing)?|appointments?|checkout|shopping cart|payments?|pay online|contact form|search|sign[ -]?in|log[ -]?in|accounts?|newsletter|upload|download|pick items|choose a pickup|reserve)\b/i,
    "content" => /\b(?:content|copy|text|photos?|images?|videos?|media|write|provide)\b/i,
    "brand_assets" => /\b(?:logo|brand(?:ing)?|colou?rs?|design references?|style guide|visual identity)\b/i,
    "domain_hosting" => /\b(?:domain|hosting|host(?:ed)?|website address|URL)\b/i,
    "timeline" => /\b(?:timeline|deadline|launch|within\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:days?|weeks?|months?|years?)|(?:in|by)\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:days?|weeks?|months?|years?)|ASAP|urgent|by\s+\w+(?:\s+\d{1,2})?)\b/i,
    "integrations" => /\b(?:integrat(?:e|es|ed|ing|ion|ions)|connect(?:s|ed|ing)? with|sync(?:s|ed|ing)? with|CRM|Mailchimp|Stripe|Google Calendar|Zapier|Salesforce|HubSpot|Shopify)\b/i,
    "budget" => /\b(?:budget|cost|price|spend|currency)\b|[$€£₹]\s?\d|\b(?:USD|INR|EUR|GBP)\s?\d/i,
    "maintenance" => /\b(?:maint(?:ain|enance)|updat(?:e|es|ed|ing)|support|manage after|ongoing)\b/i
  }.freeze
  UNCERTAIN_LANGUAGE = /\b(?:not sure|not certain|unsure|don't know|do not know|no idea|maybe|probably|perhaps|possibly|i think|we think|might|may want|may need|undecided|not decided|haven't decided|have not decided|wonder if|whether)\b/i
  NEGATIVE_LANGUAGE = /\b(?:no|not|never|don't|do not|doesn't|does not|isn't|is not|aren't|are not|without|won't|will not|needn't|need not|cannot|can't|exclude|excluding)\b/i
  QUESTION_LANGUAGE = /\?|\A\s*(?:do|does|did|is|are|was|were|can|could|would|should|what|which|who|where|when|how|why)\b/i
  FEATURE_ACTION_LANGUAGE = /\b(?:visitors?|customers?|users?|clients?)\b.*\b(?:book|buy|purchase|pay|send|submit|sign[ -]?in|log[ -]?in|search|download|upload|pick|choose|reserve)\b/i
  EMAIL_OR_UPI_PATTERN = /(?<![\w.+-])[A-Z0-9.!#$%&'*+\/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)*(?![\w-])/i
  PHONE_PATTERN = /\+?\d(?:[\d\s().-]*\d){8,}/
  PRIVATE_TOKEN_PREFIX = "ONEASK_PRIVATE_DATA_"

  DELIVERABLES = [
    { key: "requirements", title: "Approved project requirements" },
    { key: "sitemap", title: "Page list and site structure" },
    { key: "content", title: "Client-provided text and media" },
    { key: "design", title: "Reviewed design direction" },
    { key: "implementation", title: "Website implementation" },
    { key: "testing", title: "Responsive and functional testing" },
    { key: "launch", title: "Launch and handoff" }
  ].freeze

  class ApiError < StandardError
    attr_reader :status, :code

    def initialize(status, code, message)
      super(message)
      @status = status
      @code = code
    end
  end

  class RateLimiter
    def initialize(max_requests: Integer(ENV.fetch("ONEASK_RATE_LIMIT_MAX", "20")),
                   window_seconds: Float(ENV.fetch("ONEASK_RATE_LIMIT_WINDOW_SECONDS", "60")),
                   max_clients: Integer(ENV.fetch("ONEASK_RATE_LIMIT_MAX_CLIENTS", "10000")),
                   cleanup_interval: Float(ENV.fetch("ONEASK_RATE_LIMIT_CLEANUP_SECONDS", "30")))
      @max_requests = [max_requests, 1].max
      @window_seconds = window_seconds.positive? ? window_seconds : 60.0
      @max_clients = [max_clients, 1].max
      @cleanup_interval = cleanup_interval.positive? ? cleanup_interval : 30.0
      @buckets = {}
      @mutex = Mutex.new
      @last_cleanup = 0.0
    end

    def allow?(key, now_ts = Process.clock_gettime(Process::CLOCK_MONOTONIC))
      @mutex.synchronize do
        cutoff = now_ts - @window_seconds
        if now_ts - @last_cleanup >= @cleanup_interval
          @buckets.delete_if do |_client, timestamps|
            timestamps.reject! { |ts| ts <= cutoff }
            timestamps.empty?
          end
          @last_cleanup = now_ts
        end

        bucket = @buckets[key]
        unless bucket
          return [false, [@window_seconds.ceil, 1].max] if @buckets.length >= @max_clients
          bucket = @buckets[key] = []
        end
        bucket.reject! { |ts| ts <= cutoff }
        if bucket.length >= @max_requests
          retry_after = ((bucket.first + @window_seconds) - now_ts).ceil
          return [false, [retry_after, 1].max]
        end
        bucket << now_ts
        [true, 0]
      end
    end
  end

  class App
    MAX_BODY_BYTES = 1_000_000
    MAX_SOURCE_CHARS = 20_000
    MAX_REFINE_CHARS = 8_000
    MAX_ANSWER_CHARS = 2_000
    PUBLIC_BRIEF_LIMIT = 5
    PUBLIC_BRIEF_WINDOW_SECONDS = 900
    PUBLIC_BRIEF_MAX_CLIENTS = 10_000

    def initialize(db_path: ENV.fetch("ONEASK_DB_PATH", File.expand_path("data/oneask.sqlite3", __dir__)),
                   admin_token: ENV["ONEASK_ADMIN_TOKEN"], public_app_url: ENV["ONEASK_PUBLIC_APP_URL"],
                   extractor: nil, refiner: nil, rate_limiter: nil)
      @db_path = db_path
      @admin_token = admin_token
      @public_app_url = public_app_url.to_s.sub(%r{/\z}, "")
      @database_url = ENV["ONEASK_DATABASE_URL"].to_s
      @extractor = extractor || method(:extract_facts)
      @refiner = refiner || method(:refine_prompt_with_llm)
      @rate_limiter = rate_limiter || RateLimiter.new
      @public_brief_submissions = {}
      @public_brief_submissions_mutex = Mutex.new
      FileUtils.mkdir_p(File.dirname(@db_path), mode: 0o700) if @database_url.empty?
      migrate
    end

    def call(method, path, headers = {}, body = nil, client_ip = "local")
      route_path, query = path.to_s.split("?", 2)
      return response(200, { status: "ok" }) if method == "GET" && route_path == "/api/health"
      return response(204, nil) if method == "OPTIONS"

      if method == "POST" && route_path == "/api/refine"
        limited = rate_limit_response(client_ip)
        return limited if limited
        return refine_brief(parse_json(body))
      end

      segments = route_path.split("/").reject(&:empty?).map { |segment| segment.force_encoding(Encoding::UTF_8) }
      if method == "POST" && route_path == "/api/public/briefs"
        enforce_public_brief_limit!(client_ip)
        return create_brief(parse_json(body), create_client_link: true)
      end
      if method == "POST" && route_path == "/api/briefs"
        require_admin(headers)
        return create_brief(parse_json(body))
      end
      if method == "GET" && route_path == "/api/briefs"
        require_admin(headers)
        return response(200, list_briefs(query))
      end

      if segments[0, 2] == ["api", "briefs"] && segments.length >= 3
        require_admin(headers)
        brief_id = segments[2]
        if segments.length == 3 && method == "GET"
          return response(200, { brief: fetch_brief(brief_id) })
        elsif segments[3] == "versions" && segments.length == 4 && method == "GET"
          return response(200, { versions: fetch_brief_versions(brief_id) })
        elsif segments[3] == "share-link" && segments.length == 4 && method == "POST"
          return create_share_link(brief_id)
        elsif segments[3] == "share-link" && segments.length == 4 && method == "DELETE"
          return revoke_share_link(brief_id)
        elsif segments[3] == "follow-up" && segments.length == 4 && method == "POST"
          return create_follow_up(brief_id)
        elsif segments[3] == "follow-ups" && segments.length == 4 && method == "GET"
          return response(200, { follow_ups: fetch_follow_ups(brief_id) })
        elsif segments[3] == "approve" && segments.length == 4 && method == "POST"
          return approve_brief(brief_id)
        elsif segments[3] == "deliverables" && segments.length == 4 && method == "GET"
          return response(200, { deliverables: fetch_deliverables(brief_id) })
        elsif segments[3] == "deliverables" && segments.length == 5 && method == "PATCH"
          return update_deliverable(brief_id, segments[4], parse_json(body))
        elsif segments[3] == "items" && segments.length == 5 && method == "PATCH"
          return update_item(brief_id, segments[4], parse_json(body))
        elsif segments[3] == "export.pdf" && segments.length == 4 && method == "GET"
          return pdf_response(brief_id)
        end
      end

      if segments[0, 2] == ["api", "client-links"] && segments.length >= 3
        if (segments.length == 3 && method == "GET") ||
           (segments.length == 4 && %w[answers approvals].include?(segments[3]) && method == "POST")
          limited = rate_limit_response(client_ip)
          return limited if limited
        end
        token = segments[2]
        if segments.length == 3 && method == "GET"
          return response(200, client_view(token))
        elsif segments[3] == "answers" && segments.length == 4 && method == "POST"
          return submit_client_answer(token, parse_json(body))
        elsif segments[3] == "approvals" && segments.length == 4 && method == "POST"
          return approve_assumption(token, parse_json(body))
        end
      end

      response(404, { error: { code: "not_found", message: "No API route matches this request." } })
    rescue ApiError => e
      response(e.status, { error: { code: e.code, message: e.message } })
    rescue JSON::ParserError
      response(400, { error: { code: "invalid_json", message: "Request body must contain valid JSON." } })
    rescue StandardError => e
      warn("OneAsk API error: #{e.class}: #{e.message}")
      response(500, { error: { code: "internal_error", message: "The server could not complete the request." } })
    end

    def generate_due_follow_ups
      delay_hours = Float(ENV.fetch("ONEASK_FOLLOW_UP_AFTER_HOURS", "72"))
      unless delay_hours.finite? && delay_hours.positive?
        raise ArgumentError, "ONEASK_FOLLOW_UP_AFTER_HOURS must be a finite number greater than zero"
      end
      cutoff = (Time.now.utc - delay_hours * 3_600).iso8601
      generated = 0
      with_db do |db|
        db.transaction(:immediate)
        due = db.execute(<<~SQL, [cutoff])
          SELECT p.brief_id, p.item_key, i.label, i.question, i.choices_json
          FROM question_prompts p
          JOIN brief_items i ON i.brief_id = p.brief_id AND i.key = p.item_key
          JOIN share_links s ON s.brief_id = p.brief_id AND s.active = 1
          WHERE i.status = 'missing'
            AND p.first_shown_at IS NOT NULL
            AND p.follow_up_created_at IS NULL
            AND p.first_shown_at <= ?
            AND i.key = (
              SELECT current.key FROM brief_items current
              WHERE current.brief_id = i.brief_id AND current.status = 'missing'
              ORDER BY current.rank DESC LIMIT 1
            )
        SQL
        due.each do |row|
          item = { label: row["label"], question: row["question"], choices: JSON.parse(row["choices_json"]) }
          timestamp = now
          db.execute("INSERT INTO follow_ups(id, brief_id, item_key, draft, created_at) VALUES (?, ?, ?, ?, ?)",
                     [SecureRandom.uuid, row["brief_id"], row["item_key"], follow_up_text(item), timestamp])
          db.execute("UPDATE question_prompts SET follow_up_created_at = ? WHERE brief_id = ? AND item_key = ?",
                     [timestamp, row["brief_id"], row["item_key"]])
          generated += 1
        end
        db.commit
      end
      generated
    end

    private

    def response(status, data, headers = {})
      [status, headers.merge("Content-Type" => "application/json; charset=utf-8"), data.nil? ? "" : JSON.generate(data)]
    end

    def rate_limit_response(client_ip)
      allowed, retry_after = @rate_limiter.allow?(client_ip.to_s)
      return nil if allowed

      response(429, { error: { code: "rate_limited", message: "Too many requests. Please wait #{retry_after}s and try again." } },
               { "Retry-After" => retry_after.to_s })
    end

    def parse_json(body)
      raw = body.to_s
      raise ApiError.new(413, "body_too_large", "Request body exceeds the 1 MB limit.") if raw.bytesize > MAX_BODY_BYTES
      value = JSON.parse(raw.empty? ? "{}" : raw)
      raise ApiError.new(400, "invalid_body", "Request JSON must be an object.") unless value.is_a?(Hash)
      value
    end

    def require_admin(headers)
      raise ApiError.new(503, "admin_auth_not_configured", "Set ONEASK_ADMIN_TOKEN before using developer endpoints.") if @admin_token.to_s.empty?
      authorization = headers["Authorization"] || headers["authorization"]
      candidate = authorization.to_s.sub(/\ABearer\s+/i, "")
      valid = secure_equal?(candidate, @admin_token)
      raise ApiError.new(401, "unauthorized", "A valid Bearer token is required.") unless valid
    end

    def secure_equal?(left, right)
      return false unless left.bytesize == right.bytesize
      difference = 0
      left.bytes.zip(right.bytes) { |a, b| difference |= a ^ b }
      difference.zero?
    end

    def with_db
      db = if @database_url.empty?
        SQLite3::Database.new(@db_path)
      else
        require_relative "postgres_database"
        PostgresDatabase.new(@database_url)
      end
      db.results_as_hash = true
      db.busy_timeout = 5_000
      db.execute("PRAGMA foreign_keys = ON") if db.is_a?(SQLite3::Database)
      yield db
    ensure
      db.close if db
    end

    def migrate
      with_db do |db|
        migration = lambda do
          db.execute_batch(<<~SQL) if db.respond_to?(:schema_version)
            CREATE TABLE IF NOT EXISTS oneask_schema_version (version INTEGER NOT NULL);
            INSERT INTO oneask_schema_version(version)
              SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM oneask_schema_version);
          SQL
          db.transaction(:exclusive)
          version = db.respond_to?(:schema_version) ? db.schema_version : db.get_first_value("PRAGMA user_version").to_i

          if version < 2
            db.execute_batch(<<~SQL)
              CREATE TABLE IF NOT EXISTS briefs (
                id TEXT PRIMARY KEY,
                source_text TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                approved_at TEXT
              );
              CREATE TABLE IF NOT EXISTS brief_items (
                brief_id TEXT NOT NULL REFERENCES briefs(id) ON DELETE CASCADE,
                key TEXT NOT NULL,
                label TEXT NOT NULL,
                question TEXT NOT NULL,
                choices_json TEXT NOT NULL,
                rank INTEGER NOT NULL,
                status TEXT NOT NULL CHECK(status IN ('confirmed', 'missing', 'assumption')),
                value TEXT,
                evidence_quote TEXT,
                approved INTEGER NOT NULL DEFAULT 0,
                reviewed INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (brief_id, key)
              );
              CREATE TABLE IF NOT EXISTS share_links (
                brief_id TEXT PRIMARY KEY REFERENCES briefs(id) ON DELETE CASCADE,
                token_hash TEXT NOT NULL UNIQUE,
                active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
              );
              CREATE TABLE IF NOT EXISTS answers (
                id TEXT PRIMARY KEY,
                brief_id TEXT NOT NULL REFERENCES briefs(id) ON DELETE CASCADE,
                item_key TEXT NOT NULL,
                answer TEXT NOT NULL,
                not_sure INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
              );
              CREATE TABLE IF NOT EXISTS deliverables (
                brief_id TEXT NOT NULL REFERENCES briefs(id) ON DELETE CASCADE,
                key TEXT NOT NULL,
                title TEXT NOT NULL,
                done INTEGER NOT NULL DEFAULT 0,
                position INTEGER NOT NULL,
                PRIMARY KEY (brief_id, key)
              );
              CREATE TABLE IF NOT EXISTS follow_ups (
                id TEXT PRIMARY KEY,
                brief_id TEXT NOT NULL REFERENCES briefs(id) ON DELETE CASCADE,
                item_key TEXT NOT NULL,
                draft TEXT NOT NULL,
                created_at TEXT NOT NULL
              );
              CREATE TABLE IF NOT EXISTS question_prompts (
                brief_id TEXT NOT NULL REFERENCES briefs(id) ON DELETE CASCADE,
                item_key TEXT NOT NULL,
                first_shown_at TEXT,
                follow_up_created_at TEXT,
                PRIMARY KEY (brief_id, item_key)
              );
              CREATE TABLE IF NOT EXISTS brief_versions (
                id TEXT PRIMARY KEY,
                brief_id TEXT NOT NULL REFERENCES briefs(id) ON DELETE CASCADE,
                version_number INTEGER NOT NULL,
                action TEXT NOT NULL,
                actor TEXT NOT NULL,
                item_key TEXT,
                created_at TEXT NOT NULL,
                before_json TEXT,
                after_json TEXT NOT NULL,
                UNIQUE (brief_id, version_number)
              );
            SQL
            brief_columns = if db.respond_to?(:table_columns)
              db.table_columns("briefs")
            else
              db.execute("PRAGMA table_info(briefs)").map { |column| column["name"] }
            end
            db.execute("ALTER TABLE briefs ADD COLUMN approved_at TEXT") unless brief_columns.include?("approved_at")
            item_columns = if db.respond_to?(:table_columns)
              db.table_columns("brief_items")
            else
              db.execute("PRAGMA table_info(brief_items)").map { |column| column["name"] }
            end
            db.execute("ALTER TABLE brief_items ADD COLUMN reviewed INTEGER NOT NULL DEFAULT 0") unless item_columns.include?("reviewed")
            db.execute_batch(<<~SQL)
              CREATE INDEX IF NOT EXISTS idx_brief_items_status_approval
                ON brief_items(brief_id, status, approved);
              CREATE INDEX IF NOT EXISTS idx_brief_items_reviewed
                ON brief_items(brief_id, reviewed);
              CREATE INDEX IF NOT EXISTS idx_answers_evidence
                ON answers(brief_id, item_key, answer, not_sure);
              CREATE INDEX IF NOT EXISTS idx_follow_ups_brief_created
                ON follow_ups(brief_id, created_at DESC);
              CREATE INDEX IF NOT EXISTS idx_question_prompts_due
                ON question_prompts(first_shown_at, follow_up_created_at, item_key);
              CREATE INDEX IF NOT EXISTS idx_brief_versions_brief_number
                ON brief_versions(brief_id, version_number);
            SQL
            if db.respond_to?(:set_schema_version)
              db.set_schema_version(2)
            else
              db.execute_batch("PRAGMA user_version = 2")
            end
          end
          db.commit
        end

        if db.respond_to?(:with_migration_lock)
          db.with_migration_lock(&migration)
        else
          migration.call
        end
      end
      File.chmod(0o600, @db_path) if @database_url.empty? && File.file?(@db_path)
    end

    def now
      Time.now.utc.iso8601
    end

    def capture_brief_state(db, id)
      brief = db.execute("SELECT approved_at FROM briefs WHERE id = ?", [id]).first
      return nil unless brief
      {
        items: db.execute(
          "SELECT key, status, value, evidence_quote, approved, reviewed FROM brief_items WHERE brief_id = ? ORDER BY rank DESC",
          [id]
        ),
        deliverables: db.execute(
          "SELECT key, title, done FROM deliverables WHERE brief_id = ? ORDER BY position",
          [id]
        ),
        approved_at: brief["approved_at"]
      }
    end

    def record_brief_version(db, id, action, actor, item_key: nil, before_state: nil)
      version_number = db.get_first_value(
        "SELECT COALESCE(MAX(version_number), 0) + 1 FROM brief_versions WHERE brief_id = ?",
        [id]
      ).to_i
      db.execute(
        "INSERT INTO brief_versions(id, brief_id, version_number, action, actor, item_key, created_at, before_json, after_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [SecureRandom.uuid, id, version_number, action, actor, item_key, now,
         before_state && JSON.generate(before_state), JSON.generate(capture_brief_state(db, id))]
      )
    end

    def fetch_brief_versions(id)
      with_db do |db|
        brief_exists!(db, id)
        db.execute(
          "SELECT version_number, action, actor, item_key, created_at, before_json, after_json FROM brief_versions WHERE brief_id = ? ORDER BY version_number",
          [id]
        ).map do |row|
          {
            version: row["version_number"], action: row["action"], actor: row["actor"],
            item_key: row["item_key"], created_at: row["created_at"],
            before: row["before_json"] && JSON.parse(row["before_json"]),
            after: JSON.parse(row["after_json"])
          }
        end
      end
    end

    def checklist_item(key)
      CHECKLIST.find { |item| item[:key] == key }
    end

    def enforce_public_brief_limit!(remote_ip)
      begin
        client_ip = IPAddr.new(remote_ip.to_s).to_s
      rescue IPAddr::InvalidAddressError
        raise ApiError.new(400, "invalid_client_address", "The request does not have a valid client address.")
      end

      now = Process.clock_gettime(Process::CLOCK_MONOTONIC)
      @public_brief_submissions_mutex.synchronize do
        @public_brief_submissions.delete_if do |_ip, entry|
          now - entry[:window_started_at] >= PUBLIC_BRIEF_WINDOW_SECONDS
        end

        entry = @public_brief_submissions[client_ip]
        if entry
          if entry[:count] >= PUBLIC_BRIEF_LIMIT
            raise ApiError.new(429, "public_brief_rate_limited", "Too many briefs were submitted from this address. Try again in 15 minutes.")
          end
          entry[:count] += 1
        else
          if @public_brief_submissions.length >= PUBLIC_BRIEF_MAX_CLIENTS
            raise ApiError.new(503, "public_brief_capacity", "Brief creation is temporarily busy. Please try again later.")
          end
          @public_brief_submissions[client_ip] = { count: 1, window_started_at: now }
        end
      end
    end

    def create_brief(payload, create_client_link: false)
      raw_source = payload["source_text"]
      if raw_source.nil? || (raw_source.is_a?(String) && raw_source.strip.empty?)
        raise ApiError.new(422, "validation_error", "source_text is required.")
      end
      raise ApiError.new(422, "validation_error", "source_text must be a string.") unless raw_source.is_a?(String)
      source = raw_source.strip
      raise ApiError.new(422, "validation_error", "source_text must be #{MAX_SOURCE_CHARS} characters or fewer.") if source.length > MAX_SOURCE_CHARS

      mode = payload.fetch("mode", "thorough")
      raise ApiError.new(422, "validation_error", "mode must be fast or thorough.") unless %w[fast thorough].include?(mode)
      question_overrides = payload.fetch("question_overrides", {})
      unless question_overrides.is_a?(Hash) &&
             question_overrides.all? { |key, value| checklist_item(key) && value.is_a?(String) && !value.strip.empty? && value.length <= 500 }
        raise ApiError.new(422, "validation_error", "question_overrides must map known checklist keys to non-empty questions of 500 characters or fewer.")
      end
      facts = mode == "fast" ? extract_facts_locally(source) : @extractor.call(source)
      facts = [] unless facts.is_a?(Array)
      brief_id = SecureRandom.uuid
      timestamp = now
      with_db do |db|
        db.transaction
        db.execute("INSERT INTO briefs(id, source_text, created_at, updated_at) VALUES (?, ?, ?, ?)",
                   [brief_id, source, timestamp, timestamp])
        CHECKLIST.each do |entry|
          fact = facts.find { |item| item.is_a?(Hash) && item["key"] == entry[:key] }
          status, value, quote = validated_fact(source, fact)
          db.execute(
            "INSERT INTO brief_items(brief_id, key, label, question, choices_json, rank, status, value, evidence_quote, approved, reviewed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)",
            [brief_id, entry[:key], entry[:label], question_overrides.fetch(entry[:key], entry[:question]).strip,
             JSON.generate(entry[:choices]), entry[:rank], status, value, quote]
          )
        end
        DELIVERABLES.each_with_index do |entry, index|
          db.execute("INSERT INTO deliverables(brief_id, key, title, done, position) VALUES (?, ?, ?, 0, ?)",
                     [brief_id, entry[:key], entry[:title], index])
        end
        record_brief_version(db, brief_id, "brief_created", "system")
        db.commit
      end
      result = { brief: fetch_brief(brief_id), deliverables: fetch_deliverables(brief_id) }
      if create_client_link
        _status, _headers, link_json = create_share_link(brief_id)
        link = JSON.parse(link_json)
        result[:client_url] = link["client_url"]
        result[:client_token] = link["token"]
      end
      response(201, result)
    end

    def validated_fact(source, fact)
      return ["missing", nil, nil] unless fact
      key = fact["key"].to_s
      return ["missing", nil, nil] unless checklist_item(key)
      return ["missing", nil, nil] unless fact["value"].is_a?(String) && fact["quote"].is_a?(String)
      status_hint = fact["status"].to_s.downcase
      return ["missing", nil, nil] unless %w[confirmed assumption].include?(status_hint)
      value = fact["value"].strip
      quote = fact["quote"]
      return ["missing", nil, nil] if value.empty? || quote.empty? || !source.include?(quote)
      status = if status_hint == "assumption" || uncertain_language?(quote)
                 "assumption"
               else
                 "confirmed"
               end
      [status, value[0, 2_000], quote[0, 2_000]]
    end

    def extract_facts(source)
      return extract_facts_locally(source) if ENV["OPENAI_API_KEY"].to_s.empty?
      ai_source, private_values = mask_personal_data(source)

      base = ENV.fetch("OPENAI_BASE_URL", "https://api.openai.com/v1").sub(%r{/\z}, "")
      uri = URI("#{base}/chat/completions")
      raise ApiError.new(503, "extraction_configuration_error", "OPENAI_BASE_URL must be an HTTP(S) URL with a host.") unless uri.is_a?(URI::HTTP) && !uri.host.to_s.empty?
      unless uri.scheme == "https" || loopback_host?(uri.host)
        raise ApiError.new(503, "extraction_configuration_error", "OPENAI_BASE_URL must use HTTPS unless it points to a loopback host.")
      end
      keys = CHECKLIST.map { |item| item[:key] }
      request = Net::HTTP::Post.new(uri)
      request["Authorization"] = "Bearer #{ENV.fetch('OPENAI_API_KEY')}"
      request["Content-Type"] = "application/json"
      request.body = JSON.generate(
        model: ENV.fetch("OPENAI_MODEL", "gpt-4o-mini"),
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: "Extract only facts explicitly stated by the client. Return JSON {\"facts\":[{\"key\":\"...\",\"value\":\"...\",\"quote\":\"exact source text\",\"status\":\"confirmed|assumption\"}]}. Keys must be selected from #{keys.join(', ')}. Every fact must include an exact verbatim quote from the user text. Omit unsupported or missing details. Mark uncertainty such as 'not sure' as assumption. Never infer a confirmed fact." },
          { role: "user", content: ai_source }
        ]
      )
      http = Net::HTTP.new(uri.host, uri.port)
      http.use_ssl = uri.scheme == "https"
      http.open_timeout = 5
      http.read_timeout = 25
      result = http.start { |connection| connection.request(request) }
      unless result.is_a?(Net::HTTPSuccess)
        raise ApiError.new(502, "extraction_failed", "The configured extraction service rejected the brief.")
      end
      parsed = JSON.parse(result.body)
      content = parsed.dig("choices", 0, "message", "content") if parsed.is_a?(Hash)
      extracted = JSON.parse(content.to_s)
      facts = extracted["facts"] if extracted.is_a?(Hash)
      raise ApiError.new(502, "extraction_failed", "The extraction service returned an invalid response.") unless facts.is_a?(Array)
      restore_private_values(facts, private_values)
    rescue Net::OpenTimeout, Net::ReadTimeout, Net::HTTPError, SocketError, SystemCallError, IOError, OpenSSL::SSL::SSLError => e
      warn("OneAsk extraction request failed: #{e.class}")
      raise ApiError.new(502, "extraction_unavailable", "The configured extraction service could not be reached.")
    rescue URI::InvalidURIError
      raise ApiError.new(503, "extraction_configuration_error", "OPENAI_BASE_URL must be a valid HTTP(S) URL.")
    rescue JSON::ParserError
      raise ApiError.new(502, "extraction_failed", "The extraction service returned invalid JSON.")
    end

    def refine_brief(payload)
      raw = payload.key?("prompt") ? payload["prompt"] : payload["source_text"]
      raise ApiError.new(422, "validation_error", "prompt must be a string.") unless raw.is_a?(String)
      text = raw.strip
      raise ApiError.new(422, "validation_error", "prompt is required.") if text.empty?
      if text.length > MAX_REFINE_CHARS
        raise ApiError.new(422, "validation_error", "prompt must be #{MAX_REFINE_CHARS} characters or fewer.")
      end

      refined = @refiner.call(text)
      normalized = normalize_refinement(refined)
      response(200, { original: text, result: normalized, generated_at: now })
    end

    def refine_prompt_with_llm(text)
      api_key = ENV["OPENAI_API_KEY"].to_s
      if api_key.empty?
        raise ApiError.new(503, "ai_not_configured", "AI refinement is not configured yet. Set OPENAI_API_KEY on the Ruby backend and restart it.")
      end

      base = ENV.fetch("OPENAI_BASE_URL", "https://api.openai.com/v1").sub(%r{/\z}, "")
      uri = URI("#{base}/chat/completions")
      unless uri.is_a?(URI::HTTP) && !uri.host.to_s.empty?
        raise ApiError.new(503, "ai_configuration_error", "OPENAI_BASE_URL must be an HTTP(S) URL with a host.")
      end
      unless uri.scheme == "https" || loopback_host?(uri.host)
        raise ApiError.new(503, "ai_configuration_error", "OPENAI_BASE_URL must use HTTPS unless it points to a loopback host.")
      end

      read_timeout = Float(ENV.fetch("ONEASK_REFINE_TIMEOUT_SECONDS", "25"))
      read_timeout = 25.0 unless read_timeout.finite? && read_timeout.positive?

      request = Net::HTTP::Post.new(uri)
      request["Authorization"] = "Bearer #{api_key}"
      request["Content-Type"] = "application/json"
      ai_text, private_values = mask_personal_data(text)
      request.body = JSON.generate(
        model: ENV.fetch("OPENAI_MODEL", "gpt-4o-mini"),
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: "You turn rough project notes into a clear, actionable website/product brief. Return ONLY valid JSON with keys: {\"goal\": string, \"context\": string, \"requirements\": string[], \"output_format\": string, \"open_questions\": string[]}. Do not invent budgets, deadlines, or facts that are not in the user notes — put missing or uncertain items in open_questions. Keep entries concise and practical."
          },
          { role: "user", content: ai_text }
        ]
      )
      http = Net::HTTP.new(uri.host, uri.port)
      http.use_ssl = uri.scheme == "https"
      http.open_timeout = 5
      http.read_timeout = read_timeout
      result = http.start { |connection| connection.request(request) }
      unless result.is_a?(Net::HTTPSuccess)
        raise ApiError.new(502, "refinement_failed", "The configured AI service rejected the request.")
      end
      parsed = JSON.parse(result.body)
      content = parsed.dig("choices", 0, "message", "content") if parsed.is_a?(Hash)
      restore_private_values(JSON.parse(content.to_s), private_values)
    rescue Net::OpenTimeout, Net::ReadTimeout
      raise ApiError.new(504, "refinement_timeout", "The AI refinement request timed out. Please try again.")
    rescue Net::HTTPError, SocketError, SystemCallError, IOError, OpenSSL::SSL::SSLError => e
      warn("OneAsk refinement request failed: #{e.class}")
      raise ApiError.new(502, "refinement_unavailable", "The configured AI service could not be reached.")
    rescue URI::InvalidURIError
      raise ApiError.new(503, "ai_configuration_error", "OPENAI_BASE_URL must be a valid HTTP(S) URL.")
    rescue JSON::ParserError
      raise ApiError.new(502, "refinement_failed", "The AI service returned invalid JSON.")
    end

    def mask_personal_data(text)
      matches = []
      text.to_enum(:scan, EMAIL_OR_UPI_PATTERN).each do
        match = Regexp.last_match
        matches << [match.begin(0), match.end(0), match[0]]
      end
      text.to_enum(:scan, PHONE_PATTERN).each do
        match = Regexp.last_match
        matches << [match.begin(0), match.end(0), match[0]] if match[0].count("0-9") >= 10
      end

      selected_matches = []
      matches.sort_by(&:first).each do |match|
        selected_matches << match if selected_matches.empty? || match[0] >= selected_matches.last[1]
      end

      replacements = {}
      masked = text.dup
      selected_matches.reverse_each.with_index do |(start_index, end_index, value), index|
        token = "#{PRIVATE_TOKEN_PREFIX}#{index + 1}__"
        token = "#{PRIVATE_TOKEN_PREFIX}#{SecureRandom.hex(8)}__" while text.include?(token)
        replacements[token] = value
        masked[start_index...end_index] = token
      end
      [masked, replacements]
    end

    def restore_private_values(value, replacements)
      case value
      when String
        replacements.reduce(value) { |text, (token, original)| text.gsub(token, original) }
      when Array
        value.map { |item| restore_private_values(item, replacements) }
      when Hash
        value.transform_values { |item| restore_private_values(item, replacements) }
      else
        value
      end
    end

    def normalize_refinement(data)
      unless data.is_a?(Hash)
        raise ApiError.new(502, "refinement_failed", "The AI service returned an unexpected response format.")
      end
      goal = data["goal"].to_s.strip
      context = data["context"].to_s.strip
      output_format = data["output_format"].to_s.strip
      requirements = Array(data["requirements"]).map { |item| item.to_s.strip }.reject(&:empty?).first(12)
      open_questions = Array(data["open_questions"]).map { |item| item.to_s.strip }.reject(&:empty?).first(12)
      if goal.empty? && context.empty? && requirements.empty?
        raise ApiError.new(502, "refinement_failed", "The AI service returned an empty refinement.")
      end
      markdown = build_refined_markdown(goal, context, requirements, output_format, open_questions)
      {
        goal: goal,
        context: context,
        requirements: requirements,
        output_format: output_format,
        open_questions: open_questions,
        refined_prompt: markdown
      }
    end

    def build_refined_markdown(goal, context, requirements, output_format, open_questions)
      sections = []
      sections << "## Goal\n#{goal}" unless goal.empty?
      sections << "## Context\n#{context}" unless context.empty?
      unless requirements.empty?
        sections << "## Requirements\n#{requirements.map { |r| "- #{r}" }.join("\n")}"
      end
      sections << "## Output format\n#{output_format}" unless output_format.empty?
      unless open_questions.empty?
        sections << "## Open questions\n#{open_questions.map { |q| "- #{q}" }.join("\n")}"
      end
      sections.join("\n\n")
    end

    def extract_facts_locally(source)
      sentences = source.split(/(?<=[.!?])\s+|\n+/).map(&:strip).reject(&:empty?)
      LOCAL_EXTRACTION_PATTERNS.each_with_object([]) do |(key, pattern), facts|
        candidates = sentences.reject { |part| QUESTION_LANGUAGE.match?(part) }
        sentence = if key == "features"
                     candidates.find { |part| FEATURE_ACTION_LANGUAGE.match?(part) }
                   end
        sentence ||= candidates.find do |part|
          pattern.match?(part)
        end
        next unless sentence

        status = uncertain_language?(sentence) || NEGATIVE_LANGUAGE.match?(sentence) ? "assumption" : "confirmed"
        facts << { "key" => key, "value" => sentence, "quote" => sentence, "status" => status }
      end
    end

    def uncertain_language?(text)
      UNCERTAIN_LANGUAGE.match?(text.to_s)
    end

    def loopback_host?(host)
      return true if host.casecmp("localhost").zero?

      IPAddr.new(host.sub(/\A\[/, "").sub(/\]\z/, "")).loopback?
    rescue IPAddr::InvalidAddressError
      false
    end

    def list_briefs(query_string)
      begin
        options = URI.decode_www_form(query_string.to_s)
      rescue ArgumentError
        raise ApiError.new(400, "invalid_pagination", "Pagination query parameters are invalid.")
      end
      params = options.to_h
      raise ApiError.new(400, "invalid_pagination", "limit and cursor may each be specified only once.") if params.length != options.length

      raw_limit = params.fetch("limit", "50")
      raise ApiError.new(400, "invalid_pagination", "limit must be an integer from 1 to 100.") unless raw_limit.match?(/\A\d+\z/)
      limit = raw_limit.to_i
      raise ApiError.new(400, "invalid_pagination", "limit must be an integer from 1 to 100.") unless (1..100).cover?(limit)

      cursor = decode_brief_cursor(params["cursor"])
      cursor_filter = cursor ? "WHERE (b.created_at < ? OR (b.created_at = ? AND b.id < ?))" : ""
      query_params = cursor ? [cursor["created_at"], cursor["created_at"], cursor["id"], limit + 1] : [limit + 1]
      with_db do |db|
        rows = db.execute(<<~SQL, query_params)
          SELECT b.id, b.created_at, b.updated_at, b.approved_at,
                 (SELECT COUNT(*) FROM brief_items i WHERE i.brief_id = b.id AND i.status = 'missing') AS missing_count,
                 (SELECT COUNT(*) FROM brief_items i WHERE i.brief_id = b.id AND i.status = 'assumption' AND i.approved = 0) AS pending_approval_count,
                 (SELECT COUNT(*) FROM brief_items i WHERE i.brief_id = b.id AND i.reviewed = 0) AS unreviewed_count,
                 EXISTS(SELECT 1 FROM share_links s WHERE s.brief_id = b.id AND s.active = 1) AS share_link_active
          FROM briefs b
          #{cursor_filter}
          ORDER BY b.created_at DESC, b.id DESC
          LIMIT ?
        SQL
        has_more = rows.length > limit
        page = rows.first(limit).map do |row|
          { id: row["id"], status: status_for(row["missing_count"], row["pending_approval_count"], row["unreviewed_count"], row["approved_at"]),
            missing_count: row["missing_count"], pending_approval_count: row["pending_approval_count"],
            unreviewed_count: row["unreviewed_count"],
            share_link_active: row["share_link_active"] == 1, created_at: row["created_at"], updated_at: row["updated_at"] }
        end
        last = rows[limit - 1]
        next_cursor = if has_more && last
                        Base64.urlsafe_encode64(JSON.generate(created_at: last["created_at"], id: last["id"]), padding: false)
                      end
        { briefs: page, next_cursor: next_cursor }
      end
    end

    def decode_brief_cursor(value)
      return nil if value.to_s.empty?
      unless value.match?(/\A[A-Za-z0-9_-]+\z/)
        raise ApiError.new(400, "invalid_cursor", "cursor is invalid.")
      end

      data = JSON.parse(Base64.urlsafe_decode64(value))
      unless data.is_a?(Hash) && data["created_at"].is_a?(String) && data["id"].is_a?(String) &&
             !data["created_at"].empty? && !data["id"].empty?
        raise ApiError.new(400, "invalid_cursor", "cursor is invalid.")
      end
      data
    rescue ArgumentError, JSON::ParserError
      raise ApiError.new(400, "invalid_cursor", "cursor is invalid.")
    end

    def fetch_brief(id)
      with_db do |db|
        brief = db.execute("SELECT * FROM briefs WHERE id = ?", [id]).first
        raise ApiError.new(404, "brief_not_found", "Brief was not found.") unless brief
        items = db.execute("SELECT * FROM brief_items WHERE brief_id = ? ORDER BY rank DESC", [id]).map do |row|
          item_hash(row)
        end
        missing_count = items.count { |item| item[:status] == "missing" }
        pending_count = items.count { |item| item[:status] == "assumption" && !item[:approved] }
        unreviewed_count = items.count { |item| !item[:reviewed] }
        acceptance_criteria = items.select { |item| item[:status] == "confirmed" }.map do |item|
          { key: item[:key], label: item[:label], requirement: item[:value],
            evidence_quote: item[:evidence_quote], done: false }
        end
        {
          id: brief["id"], source_text: brief["source_text"],
          status: status_for(missing_count, pending_count, unreviewed_count, brief["approved_at"]),
          items: items, next_question: items.find { |item| item[:status] == "missing" },
          acceptance_criteria: acceptance_criteria,
          version: db.get_first_value("SELECT COALESCE(MAX(version_number), 0) FROM brief_versions WHERE brief_id = ?", [id]).to_i,
          approved_at: brief["approved_at"],
          created_at: brief["created_at"], updated_at: brief["updated_at"]
        }
      end
    end

    def status_for(missing_count, pending_count, unreviewed_count, approved_at)
      return "collecting" if missing_count.to_i.positive?
      return "needs_approval" if pending_count.to_i.positive?
      return "ready_for_review" if unreviewed_count.to_i.positive?
      return "approved" unless approved_at.to_s.empty?
      "ready_for_approval"
    end

    def item_hash(row)
      { key: row["key"], label: row["label"], question: row["question"],
        choices: JSON.parse(row["choices_json"]), rank: row["rank"], status: row["status"],
        value: row["value"], evidence_quote: row["evidence_quote"], approved: row["approved"] == 1,
        reviewed: row["reviewed"] == 1 }
    end

    def create_share_link(id)
      fetch_brief(id)
      token = SecureRandom.urlsafe_base64(32, false)
      with_db do |db|
        db.execute(
          "INSERT INTO share_links(brief_id, token_hash, active, created_at) VALUES (?, ?, 1, ?) ON CONFLICT(brief_id) DO UPDATE SET token_hash = excluded.token_hash, active = 1, created_at = excluded.created_at",
          [id, Digest::SHA256.hexdigest(token), now]
        )
      end
      client_url = @public_app_url.empty? ? nil : "#{@public_app_url}/?client_token=#{URI.encode_www_form_component(token)}"
      response(201, { token: token, client_url: client_url, api_url: "/api/client-links/#{token}",
                     note: "The token is shown only in this response. Store it securely." })
    end

    def revoke_share_link(id)
      with_db do |db|
        brief_exists!(db, id)
        link = db.execute("SELECT active FROM share_links WHERE brief_id = ?", [id]).first
        raise ApiError.new(404, "share_link_not_found", "No share link exists for this brief.") unless link
        db.execute("UPDATE share_links SET active = 0 WHERE brief_id = ?", [id])
      end
      response(200, { revoked: true })
    end

    def share_brief(token)
      digest = Digest::SHA256.hexdigest(token)
      with_db do |db|
        link = db.execute("SELECT brief_id FROM share_links WHERE token_hash = ? AND active = 1", [digest]).first
        raise ApiError.new(404, "client_link_not_found", "This client link is invalid or has been revoked.") unless link
        link["brief_id"]
      end
    end

    def client_view(token)
      id = share_brief(token)
      brief = fetch_brief(id)
      items = brief[:items]
      next_question = items.find { |item| item[:status] == "missing" }
      pending_approvals = items.select { |item| item[:status] == "assumption" && !item[:approved] }
                               .map { |item| { key: item[:key], label: item[:label], value: item[:value] } }
      mark_question_shown(id, next_question[:key]) if next_question
      {
        brief_id: id, status: brief[:status], complete: next_question.nil?,
        question: next_question && { key: next_question[:key], label: next_question[:label],
                                     prompt: next_question[:question], choices: next_question[:choices] },
        pending_approvals: pending_approvals
      }
    end

    def submit_client_answer(token, payload)
      raw_answer = payload["answer"]
      key = payload["key"]
      if raw_answer.nil? || (raw_answer.is_a?(String) && raw_answer.strip.empty?)
        raise ApiError.new(422, "validation_error", "answer is required.")
      end
      raise ApiError.new(422, "validation_error", "answer must be a string.") unless raw_answer.is_a?(String)
      if key.nil? || (key.is_a?(String) && key.empty?)
        raise ApiError.new(422, "validation_error", "key is required.")
      end
      raise ApiError.new(422, "validation_error", "key must be a string.") unless key.is_a?(String)
      answer = raw_answer.strip
      raise ApiError.new(422, "validation_error", "answer is required.") if answer.empty?
      raise ApiError.new(422, "validation_error", "answer must be #{MAX_ANSWER_CHARS} characters or fewer.") if answer.length > MAX_ANSWER_CHARS
      not_sure = uncertain_language?(answer)
      id = nil
      with_db do |db|
        db.transaction(:immediate)
        link = db.execute("SELECT brief_id FROM share_links WHERE token_hash = ? AND active = 1",
                          [Digest::SHA256.hexdigest(token)]).first
        raise ApiError.new(404, "client_link_not_found", "This client link is invalid or has been revoked.") unless link
        id = link["brief_id"]
        before_state = capture_brief_state(db, id)
        active = db.execute("SELECT key FROM brief_items WHERE brief_id = ? AND status = 'missing' ORDER BY rank DESC LIMIT 1",
                            [id]).first
        raise ApiError.new(409, "no_open_question", "There is no unanswered checklist question.") unless active
        raise ApiError.new(409, "not_current_question", "Answer the current highest-priority question first.") unless active["key"] == key
        status = not_sure ? "assumption" : "confirmed"
        quote = not_sure ? nil : answer
        db.execute("UPDATE brief_items SET status = ?, value = ?, evidence_quote = ?, approved = 0, reviewed = 0 WHERE brief_id = ? AND key = ?",
                   [status, answer, quote, id, key])
        db.execute("INSERT INTO answers(id, brief_id, item_key, answer, not_sure, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                   [SecureRandom.uuid, id, key, answer, not_sure ? 1 : 0, now])
        db.execute("UPDATE briefs SET updated_at = ?, approved_at = NULL WHERE id = ?", [now, id])
        record_brief_version(db, id, "client_answered", "client", item_key: key, before_state: before_state)
        db.commit
      end
      response(200, { accepted: true, client_view: client_view(token) })
    end

    def approve_assumption(token, payload)
      id = share_brief(token)
      key = payload["key"].to_s
      approved = payload["approved"]
      correction = payload["correction"]
      if correction.nil?
        raise ApiError.new(422, "validation_error", "approved must be true or false.") unless approved == true || approved == false
      else
        raise ApiError.new(422, "validation_error", "correction must be a string.") unless correction.is_a?(String)
        correction = correction.strip
        raise ApiError.new(422, "validation_error", "correction is required.") if correction.empty?
        raise ApiError.new(422, "validation_error", "correction must be #{MAX_ANSWER_CHARS} characters or fewer.") if correction.length > MAX_ANSWER_CHARS
      end
      with_db do |db|
        db.transaction(:immediate)
        row = db.execute("SELECT status FROM brief_items WHERE brief_id = ? AND key = ?", [id, key]).first
        raise ApiError.new(404, "item_not_found", "Brief item was not found.") unless row
        raise ApiError.new(409, "not_an_assumption", "Only assumptions can be approved through the client link.") unless row["status"] == "assumption"
        before_state = capture_brief_state(db, id)
        if correction
          db.execute("UPDATE brief_items SET value = ?, approved = 0, reviewed = 0 WHERE brief_id = ? AND key = ?",
                     [correction, id, key])
        else
          db.execute("UPDATE brief_items SET approved = ? WHERE brief_id = ? AND key = ?", [approved ? 1 : 0, id, key])
        end
        db.execute("UPDATE briefs SET updated_at = ?, approved_at = NULL WHERE id = ?", [now, id])
        record_brief_version(db, id, correction ? "client_corrected_assumption" : (approved ? "client_approved_assumption" : "client_rejected_assumption"),
                             "client", item_key: key, before_state: before_state)
        db.commit
      end
      result = correction ? { corrected: true } : { approved: approved }
      response(200, result.merge(client_view: client_view(token)))
    end

    def update_item(id, key, payload)
      known = checklist_item(key)
      raise ApiError.new(404, "item_not_found", "Brief item was not found.") unless known
      allowed = %w[status value evidence_quote reviewed]
      raise ApiError.new(422, "validation_error", "Only status, value, evidence_quote, and reviewed may be updated.") unless (payload.keys - allowed).empty?
      with_db do |db|
        db.transaction(:immediate)
        brief = db.execute("SELECT source_text FROM briefs WHERE id = ?", [id]).first
        raise ApiError.new(404, "brief_not_found", "Brief was not found.") unless brief
        row = db.execute("SELECT * FROM brief_items WHERE brief_id = ? AND key = ?", [id, key]).first
        raise ApiError.new(404, "item_not_found", "Brief item was not found.") unless row
        before_state = capture_brief_state(db, id)
        status = payload.fetch("status", row["status"])
        raise ApiError.new(422, "validation_error", "status must be confirmed, missing, or assumption.") unless %w[confirmed missing assumption].include?(status)
        value = payload.fetch("value", row["value"]).to_s.strip
        quote = payload.key?("evidence_quote") ? payload["evidence_quote"].to_s : row["evidence_quote"]
        quote_text = quote.to_s
        approved = row["approved"] == 1
        reviewed = payload.fetch("reviewed", true)
        raise ApiError.new(422, "validation_error", "reviewed must be true or false.") unless reviewed == true || reviewed == false
        if status == "confirmed"
          answer_quote = db.get_first_value("SELECT 1 FROM answers WHERE brief_id = ? AND item_key = ? AND answer = ? LIMIT 1", [id, key, quote_text])
          unless !quote_text.empty? && (brief["source_text"].include?(quote_text) || answer_quote)
            raise ApiError.new(422, "evidence_required", "Confirmed items require a non-empty quote copied from client-provided text or an answer.")
          end
          uncertain_answer = db.get_first_value("SELECT 1 FROM answers WHERE brief_id = ? AND item_key = ? AND answer = ? AND not_sure = 1 LIMIT 1", [id, key, quote_text])
          if uncertain_language?(quote_text) || uncertain_answer
            raise ApiError.new(422, "uncertain_evidence", "Uncertain client statements must remain assumptions.")
          end
          raise ApiError.new(422, "validation_error", "Confirmed items require a value.") if value.empty?
        elsif status == "missing"
          value = nil
          quote = nil
          approved = false
        elsif status == "assumption"
          answer_quote = db.get_first_value("SELECT 1 FROM answers WHERE brief_id = ? AND item_key = ? AND answer = ? LIMIT 1", [id, key, quote_text]) unless quote_text.empty?
          if !quote_text.empty? && !brief["source_text"].include?(quote_text) && !answer_quote
            raise ApiError.new(422, "evidence_required", "Assumption quotes must match client-provided text or an answer exactly.")
          end
          approved = false if row["status"] != "assumption" || value != row["value"] || quote != row["evidence_quote"]
        end
        approved = false unless status == "assumption"
        db.execute("UPDATE brief_items SET status = ?, value = ?, evidence_quote = ?, approved = ?, reviewed = ? WHERE brief_id = ? AND key = ?",
                   [status, value, quote, approved ? 1 : 0, reviewed ? 1 : 0, id, key])
        if status == "missing" && row["status"] != "missing"
          db.execute(<<~SQL, [id, key])
            INSERT INTO question_prompts(brief_id, item_key, first_shown_at, follow_up_created_at)
            VALUES (?, ?, NULL, NULL)
            ON CONFLICT(brief_id, item_key) DO UPDATE SET first_shown_at = NULL, follow_up_created_at = NULL
          SQL
        end
        db.execute("UPDATE briefs SET updated_at = ?, approved_at = NULL WHERE id = ?", [now, id])
        record_brief_version(db, id, "developer_updated_item", "developer", item_key: key, before_state: before_state)
        db.commit
      end
      response(200, { item: fetch_brief(id)[:items].find { |item| item[:key] == key } })
    end

    def approve_brief(id)
      with_db do |db|
        db.transaction(:immediate)
        brief_exists!(db, id)
        before_state = capture_brief_state(db, id)
        missing_count = db.get_first_value("SELECT COUNT(*) FROM brief_items WHERE brief_id = ? AND status = 'missing'", [id])
        pending_count = db.get_first_value("SELECT COUNT(*) FROM brief_items WHERE brief_id = ? AND status = 'assumption' AND approved = 0", [id])
        unreviewed_count = db.get_first_value("SELECT COUNT(*) FROM brief_items WHERE brief_id = ? AND reviewed = 0", [id])
        raise ApiError.new(409, "missing_items", "Resolve every Missing checklist item before approving the brief.") if missing_count.to_i.positive?
        raise ApiError.new(409, "assumptions_pending", "Get client approval for every assumption before approving the brief.") if pending_count.to_i.positive?
        raise ApiError.new(409, "items_unreviewed", "Review every brief item before approving the brief.") if unreviewed_count.to_i.positive?
        db.execute("UPDATE briefs SET approved_at = ?, updated_at = ? WHERE id = ?", [now, now, id])
        record_brief_version(db, id, "brief_approved", "developer", before_state: before_state)
        db.commit
      end
      response(200, { brief: fetch_brief(id) })
    end

    def create_follow_up(id)
      brief = fetch_brief(id)
      blocker = brief[:next_question]
      raise ApiError.new(409, "no_blocker", "There is no missing checklist item to follow up on.") unless blocker
      draft = follow_up_text(blocker)
      timestamp = now
      with_db do |db|
        db.transaction(:immediate)
        before_state = capture_brief_state(db, id)
        db.execute("INSERT INTO follow_ups(id, brief_id, item_key, draft, created_at) VALUES (?, ?, ?, ?, ?)",
                   [SecureRandom.uuid, id, blocker[:key], draft, timestamp])
        db.execute(<<~SQL, [id, blocker[:key], timestamp, timestamp])
          INSERT INTO question_prompts(brief_id, item_key, first_shown_at, follow_up_created_at)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(brief_id, item_key) DO UPDATE SET
            first_shown_at = COALESCE(question_prompts.first_shown_at, excluded.first_shown_at),
            follow_up_created_at = excluded.follow_up_created_at
        SQL
        record_brief_version(db, id, "follow_up_drafted", "system", item_key: blocker[:key], before_state: before_state)
        db.commit
      end
      response(201, { item_key: blocker[:key], draft: draft })
    end

    def fetch_follow_ups(id)
      with_db do |db|
        brief_exists!(db, id)
        db.execute("SELECT id, item_key, draft, created_at FROM follow_ups WHERE brief_id = ? ORDER BY created_at DESC",
                   [id]).map do |row|
          { id: row["id"], item_key: row["item_key"], draft: row["draft"], created_at: row["created_at"] }
        end
      end
    end

    def follow_up_text(blocker)
      choices = blocker[:choices].join(", ")
      "Hi! I’m putting together your website brief. To unblock #{blocker[:label].downcase}, #{blocker[:question].downcase} You can choose one of these options: #{choices}. If you’re unsure, just reply “Not sure” and I’ll note it as an assumption for your review."
    end

    def mark_question_shown(id, key)
      timestamp = now
      with_db do |db|
        db.execute(<<~SQL, [id, key, timestamp])
          INSERT INTO question_prompts(brief_id, item_key, first_shown_at, follow_up_created_at)
          VALUES (?, ?, ?, NULL)
          ON CONFLICT(brief_id, item_key) DO UPDATE SET
            first_shown_at = COALESCE(question_prompts.first_shown_at, excluded.first_shown_at)
        SQL
      end
    end

    def fetch_deliverables(id)
      with_db do |db|
        brief_exists!(db, id)
        db.execute("SELECT key, title, done FROM deliverables WHERE brief_id = ? ORDER BY position", [id]).map do |row|
          { key: row["key"], title: row["title"], done: row["done"] == 1 }
        end
      end
    end

    def update_deliverable(id, key, payload)
      done = payload["done"]
      raise ApiError.new(422, "validation_error", "done must be true or false.") unless done == true || done == false
      with_db do |db|
        db.transaction(:immediate)
        brief_exists!(db, id)
        before_state = capture_brief_state(db, id)
        exists = db.execute("SELECT 1 FROM deliverables WHERE brief_id = ? AND key = ?", [id, key]).first
        raise ApiError.new(404, "deliverable_not_found", "Deliverable was not found.") unless exists
        db.execute("UPDATE deliverables SET done = ? WHERE brief_id = ? AND key = ?", [done ? 1 : 0, id, key])
        db.execute("UPDATE briefs SET updated_at = ?, approved_at = NULL WHERE id = ?", [now, id])
        record_brief_version(db, id, "deliverable_updated", "developer", item_key: key, before_state: before_state)
        db.commit
      end
      response(200, { key: key, done: done })
    end

    def brief_exists!(db, id)
      raise ApiError.new(404, "brief_not_found", "Brief was not found.") unless db.get_first_value("SELECT 1 FROM briefs WHERE id = ?", [id])
    end

    def pdf_response(id)
      brief = fetch_brief(id)
      raise ApiError.new(409, "brief_not_approved", "Review every item and approve the brief before exporting the PDF.") unless brief[:status] == "approved"
      deliverables = fetch_deliverables(id)
      lines = ["OneAsk - Website project brief", "Brief: #{brief[:id]}",
               "Status: #{brief[:status]}", "Updated: #{brief[:updated_at]}", "",
               "CLIENT REQUEST", brief[:source_text], "", "BRIEF ITEMS"]
      brief[:items].each do |item|
        lines << "#{item[:label]} [#{item[:status]}#{item[:status] == 'assumption' ? (item[:approved] ? ', approved' : ', approval needed') : ''}]"
        lines << "Value: #{item[:value]}" if item[:value]
        lines << "Client quote: #{item[:evidence_quote]}" if item[:evidence_quote]
        lines << "Question: #{item[:question]}" if item[:status] == "missing"
        lines << ""
      end
      lines << "DELIVERABLES"
      deliverables.each { |item| lines << "#{item[:done] ? '[x]' : '[ ]'} #{item[:title]}" }
      pdf = build_pdf(lines)
      [200, { "Content-Type" => "application/pdf", "Content-Disposition" => "attachment; filename=\"oneask-brief-#{id}.pdf\"" }, pdf]
    end

    def build_pdf(lines)
      printable = lines.flat_map { |line| wrap_pdf_line(line) }
      page_lines = printable.each_slice(48).to_a
      page_lines = [[]] if page_lines.empty?
      font_id = 3 + (page_lines.length * 2)
      objects = []
      page_ids = page_lines.each_index.map { |index| 3 + index * 2 }
      objects[0] = "<< /Type /Catalog /Pages 2 0 R >>"
      objects[1] = "<< /Type /Pages /Kids [#{page_ids.map { |id| "#{id} 0 R" }.join(' ')}] /Count #{page_ids.length} >>"
      page_lines.each_with_index do |content_lines, index|
        page_id = 3 + index * 2
        stream_id = page_id + 1
        content = +"BT\n/F1 10 Tf\n50 790 Td\n14 TL\n"
        content_lines.each do |line|
          content << "(#{pdf_escape(line)}) Tj\nT*\n"
        end
        content << "ET\n"
        objects[page_id - 1] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 #{font_id} 0 R >> >> /Contents #{stream_id} 0 R >>"
        objects[stream_id - 1] = "<< /Length #{content.bytesize} >>\nstream\n#{content}endstream"
      end
      objects[font_id - 1] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
      output = +"%PDF-1.4\n"
      offsets = [0]
      objects.each_with_index do |object, index|
        offsets << output.bytesize
        output << "#{index + 1} 0 obj\n#{object}\nendobj\n"
      end
      xref_offset = output.bytesize
      output << "xref\n0 #{objects.length + 1}\n0000000000 65535 f \n"
      offsets.drop(1).each { |offset| output << format("%010d 00000 n \n", offset) }
      output << "trailer\n<< /Size #{objects.length + 1} /Root 1 0 R >>\nstartxref\n#{xref_offset}\n%%EOF\n"
      output
    end

    def wrap_pdf_line(line)
      ascii = line.to_s.encode("US-ASCII", invalid: :replace, undef: :replace, replace: "?")
      return [""] if ascii.empty?
      words = ascii.split(/\s+/).flat_map { |word| word.scan(/.{1,88}/) }
      result = []
      current = +""
      words.each do |word|
        if !current.empty? && current.length + word.length + 1 > 88
          result << current
          current = +""
        end
        current << " " unless current.empty?
        current << word[0, 88]
      end
      result << current unless current.empty?
      result
    end

    def pdf_escape(text)
      text.gsub(/[\\()]/) { |character| "\\#{character}" }
    end
  end
end
