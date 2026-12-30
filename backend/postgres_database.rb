module OneAsk
  class PostgresDatabase
    MIGRATION_LOCK_ID = 716_832_401

    def initialize(url = nil, connection: nil)
      require "pg" unless connection
      @connection = connection || PG.connect(url)
    end

    def results_as_hash=(_value)
    end

    def busy_timeout=(_value)
    end

    def execute(sql, params = [])
      return @connection.exec(sql) if params.empty?

      index = 0
      statement = sql.gsub("?") do
        index += 1
        "$#{index}"
      end
      @connection.exec_params(statement, params)
    end

    def execute_batch(sql)
      @connection.exec(sql)
    end

    def get_first_value(sql, params = [])
      execute(sql, params).first&.values&.first
    end

    def transaction(_mode = nil)
      @connection.exec("BEGIN")
      @connection.exec("SELECT pg_advisory_xact_lock(#{MIGRATION_LOCK_ID + 1})")
    end

    def commit
      @connection.exec("COMMIT")
    end

    def schema_version
      get_first_value("SELECT version FROM oneask_schema_version LIMIT 1").to_i
    end

    def set_schema_version(version)
      execute("UPDATE oneask_schema_version SET version = ?", [version])
    end

    def table_columns(table)
      execute(
        "SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ?",
        [table]
      ).map { |column| column["column_name"] }
    end

    def with_migration_lock
      @connection.exec("SELECT pg_advisory_lock(#{MIGRATION_LOCK_ID})")
      locked = true
      yield
    rescue StandardError
      @connection.exec("ROLLBACK") unless @connection.transaction_status == PG::PQTRANS_IDLE
      raise
    ensure
      @connection.exec("SELECT pg_advisory_unlock(#{MIGRATION_LOCK_ID})") if locked
    end

    def close
      @connection.close
    end
  end
end
