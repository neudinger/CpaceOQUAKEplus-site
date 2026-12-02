const handshakeFormat = 'Size-prefixed FlatBuffer · HandshakeFrame';

// Draft-04 fields mapped to the wire representation and the implementation.
function field(draft, implementation, type, meaning, wire) {
  return Object.freeze({ draft, implementation, type, meaning, wire });
}

export const steps = Object.freeze([
  {
    id: 'registration', symbol: 'reg_msg', title: 'Registration record', direction: 'client',
    format: 'Raw registration record · secure enrollment channel', reference: 'appendix-C.6',
    stateStorage: 'RegistrationMaterial',
    client: 'Derives the verifier from the password and creates the registration record.',
    server: 'Stores the record for later logins.',
    fields: [
      field('salt', 'salt', '[32]u8',
        'Random salt for processing the password.', 'Raw record'),
      field('v', 'verifier', '[32]u8',
        'Password-derived value used as the PAKE input.', 'Raw record'),
      field('pk', 'public_key', '[1216]u8',
        'Registered X-Wing public key.', 'Raw record'),
      field('kem_blind', 'kem_blind', '[32]u8',
        'Secret random value used to derive the X-Wing key pair.', 'Raw record'),
      field('U', 'client_identifier', '[]u8',
        'Client identifier with a two-byte big-endian length prefix.', 'Raw record'),
      field('S', 'server_identifier', '[]u8',
        'Server identifier with a two-byte big-endian length prefix.', 'Raw record'),
    ],
  }, {
    id: 'start', symbol: 'start', title: 'Account lookup', direction: 'client',
    format: 'Raw account identifier · application lookup', reference: 'section-8.1.1.2',
    client: 'Sends the account identifier to begin a login.',
    server: 'Matches the account identifier to its stored registration.',
    fields: [
      field('U', 'userId', '[]u8',
        'The demo sends the registration identifier as raw bytes for account lookup.', 'Raw identifier'),
    ],
  }, {
    id: 'LoginStart', symbol: 'LoginStart', title: 'Login context', direction: 'server',
    format: 'FlatBuffers table · LoginStart', reference: 'section-8.1.1.2',
    client: 'Compares the server identifier with the expected value and uses the salt to derive its login material.',
    server: 'Returns the stored salt, a fresh session identifier, and its configured identifier.',
    fields: [
      field('salt', 'salt', '[ubyte]',
        'The stored registration salt, exactly 32 bytes.', 'LoginStart.salt'),
      field('sid', 'session_identifier', '[ubyte]',
        'Fresh 32-byte session identifier for this login.', 'LoginStart.session_identifier'),
      field('S', 'server_identifier', 'string',
        'Configured server identifier.', 'LoginStart.server_identifier'),
    ],
  }, {
    id: 'msg1', symbol: 'msg1', title: 'CPace initiation', direction: 'client',
    phase: 'ClientInit', format: handshakeFormat, reference: 'appendix-C.4',
    stateStorage: 'InitState.init_message_bytes',
    client: 'Creates a fresh CPace public point.', server: 'Reads the point and starts its response.',
    fields: [
      field('Ya', 'public_point_Ya', '[32]u8',
        'Initiator’s encoded X25519 public point after a two-byte big-endian length prefix.', 'payload[2..34]'),
    ],
  }, {
    id: 'msg2', symbol: 'msg2', title: 'CPace response and OQUAKE initiation', direction: 'server',
    phase: 'ServerRespond', format: handshakeFormat, reference: 'appendix-C.4',
    stateStorage: 'RespondState.response_message_bytes',
    client: 'Processes the responder’s point and recovers the ephemeral OQUAKE public key.',
    server: 'Creates its CPace public point and the OQUAKE initiation.',
    fields: [
      field('Yb', 'public_point_Yb', '[32]u8',
        'Responder’s encoded X25519 public point after a two-byte big-endian length prefix.', 'payload[2..34]'),
      field('s', 'masked_secret', '[64]u8',
        'Masked random OQUAKE nonce.', 'payload[34..98]'),
      field('T', 'masked_t', '[1564]u8',
        'Masked part of the ephemeral ML-BUA-sKEM public key.', 'payload[98..1662]'),
      field('⍴', 'rho', '[32]u8',
        'Public matrix seed for that key.', 'payload[1662..1694]'),
    ],
  }, {
    id: 'msg3', symbol: 'msg3', title: 'OQUAKE response', direction: 'client',
    phase: 'ClientContinue', format: handshakeFormat, reference: 'appendix-C.2',
    stateStorage: 'InitiatorContinueState.continuation_message_bytes',
    client: 'Encapsulates to the recovered public key and creates an intermediate confirmation.',
    server: 'Decapsulates the ciphertext and checks the intermediate confirmation.',
    fields: [
      field('ct', 'ciphertext', '[1568]u8',
        'ML-BUA-sKEM-1024 ciphertext.', 'payload[0..1568]'),
      field('h', 'confirmation', '[32]u8',
        'Intermediate OQUAKE key confirmation.', 'payload[1568..1600]'),
    ],
  }, {
    id: 'msg4', symbol: 'msg4', title: 'Password confirmation challenge', direction: 'server',
    phase: 'ServerContinue', format: handshakeFormat, reference: 'appendix-C.3',
    stateStorage: 'ResponderContinueState.continuation_message_bytes',
    client: 'Checks client_confirm. On success it obtains its session key and prepares msg5.',
    server: 'Builds the challenge using the registered X-Wing public key and blinding value.',
    fields: [
      field('enc_c', 'encrypted', '[1152]u8',
        'Masked X-Wing ciphertext and registration blinding value.', 'payload[0..1152]'),
      field('client_confirm', 'client_confirm', '[32]u8',
        'Confirmation generated by the server for the client to verify.', 'payload[1152..1184]'),
    ],
  }, {
    id: 'msg5', symbol: 'msg5', title: 'Final confirmation', direction: 'client',
    phase: 'ClientFinish', format: handshakeFormat, reference: 'appendix-C.3',
    stateStorage: 'InitiatorFinishState.finish_message_bytes',
    client: 'Sends server_confirm and keeps its session key local.',
    server: 'Verifies server_confirm, then clears its derived session key and reports success.',
    fields: [
      field('server_confirm', 'response', '[32]u8',
        'The client sends this proof. The server checks it against ServerChallengePrivate.server_confirm.', 'payload[0..32]'),
    ],
  },
].map(step => Object.freeze({ ...step, fields: Object.freeze(step.fields) })));
