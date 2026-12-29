require "webrick"

module OneAsk
  class BoundedHTTPRequest < WEBrick::HTTPRequest
    def read_body(socket, block)
      bytes_read = 0
      bounded_block = proc do |chunk|
        bytes_read += chunk.bytesize
        if bytes_read > App::MAX_BODY_BYTES
          raise WEBrick::HTTPStatus::RequestEntityTooLarge, "request body exceeds the 1 MB limit"
        end
        block.call(chunk)
      end
      super(socket, bounded_block)
    end
  end

  class HTTPServer < WEBrick::HTTPServer
    protected

    def create_request(config)
      BoundedHTTPRequest.new(config)
    end

    def service(request, response)
      request.body
      super
    end
  end
end
