const draft = 'https://datatracker.ietf.org/doc/html/draft-vos-cfrg-pqpake-04';
const bytes = new Intl.NumberFormat('en-US');

// The protocol fields belong to the decoded payload. The transport table only
// exposes phase and payload. LoginStart has its own table; registration is raw.
export function mountMessageStructure(host) {
  host.classList.add('message-structure');
  host.innerHTML = `
    <header class="ms-heading">
      <div><p class="ms-stage"></p><h3 class="ms-title"></h3></div>
      <span class="ms-status"></span>
    </header>
    <p class="ms-route"></p>
    <div class="ms-peers">
      <div><h4>Client <span>Initiator</span></h4><p class="ms-client"></p></div>
      <div><h4>Server <span>Responder</span></h4><p class="ms-server"></p></div>
    </div>
    <div class="ms-format"></div>
    <dl class="ms-envelope" aria-label="FlatBuffers envelope fields">
      <div><dt><code>phase</code></dt><dd><code>Phase</code> = <strong class="ms-phase"></strong></dd></div>
      <div><dt><code>payload</code></dt><dd><code>[ubyte]</code> <span>required</span></dd></div>
    </dl>
    <p class="ms-storage"><span></span> <code></code></p>
    <table class="ms-table">
      <caption><span class="ms-caption"></span><small>Draft symbol above · FlatBuffers or library name below</small></caption>
      <thead><tr><th scope="col" class="ms-field">Field</th><th scope="col" class="ms-type">Type</th><th scope="col" class="ms-wire">FlatBuffers location</th><th scope="col">Meaning</th></tr></thead>
      <tbody></tbody>
    </table>
    <footer class="ms-foot"><span class="ms-notation"></span><a class="ms-context" target="_blank" rel="noopener noreferrer">Draft-04 · Appendix C.1</a><a class="ms-source" target="_blank" rel="noopener noreferrer"></a></footer>`;
  const find = selector => host.querySelector(selector);
  const tableBody = find('tbody');
  const contextSource = find('.ms-context');
  contextSource.href = draft + '#appendix-C.1';
  let previousStep;
  let previousOutcome;
  let previousBytes;
  return function render(step, event) {
    const outcome = event?.outcome;
    const size = event?.bytes;
    if (previousStep === step && previousOutcome === outcome && previousBytes === size) return;
    previousStep = step;
    previousOutcome = outcome;
    previousBytes = size;
    const fromClient = step.direction === 'client';
    const loginStart = step.id === 'LoginStart';
    const clientRejected = outcome === 'rejected' && !fromClient;
    const serverRejected = outcome === 'rejected' && fromClient;
    host.dataset.sender = step.direction;
    host.dataset.message = step.id;
    find('.ms-stage').textContent = step.phase ? 'Handshake · ' + step.symbol : step.id === 'registration' ? 'Registration · reg_msg' : 'Login setup · ' + step.symbol;
    find('.ms-title').textContent = step.title;
    find('.ms-route').textContent = fromClient ? 'Initiator → Responder' : 'Responder → Initiator';
    const status = find('.ms-status');
    status.dataset.outcome = outcome ?? '';
    const delivery = clientRejected ? 'Client rejected'
      : serverRejected ? 'Server rejected'
      : outcome === 'verified' ? 'Server verified'
      : outcome === 'registered' ? 'Stored'
      : 'Delivered';
    status.textContent = event ? `${delivery} · ${bytes.format(size)} B` : 'Preview';
    find('.ms-client').textContent = clientRejected ? 'Rejects client_confirm and ends the login before sending msg5.' : step.client;
    find('.ms-server').textContent = serverRejected && step.id === 'start'
      ? 'Finds no registration for this user ID and ends the lookup.'
      : serverRejected ? 'Rejects server_confirm and ends the login.' : step.server;
    find('.ms-format').textContent = step.format;
    find('.ms-envelope').hidden = !step.phase;
    find('.ms-phase').textContent = step.phase ?? '';
    const registration = step.id === 'registration';
    const framed = Boolean(step.phase);
    const hasWireFields = framed || loginStart;
    find('.ms-wire').hidden = !hasWireFields;
    find('.ms-storage').hidden = !step.stateStorage;
    if (step.stateStorage) {
      find('.ms-storage span').textContent = registration ? 'Flatzz registration material' : 'Outgoing bytes in the Flatzz state';
      find('.ms-storage code').textContent = step.stateStorage;
    }
    find('.ms-caption').textContent = framed ? 'Draft fields inside HandshakeFrame.payload'
      : loginStart ? 'LoginStart fields and their draft context'
      : registration ? 'Draft fields in the raw registration record' : 'Raw application lookup using the draft client identifier';
    tableBody.replaceChildren(...step.fields.map(field => {
      const doc = tableBody.ownerDocument;
      const row = doc.createElement('tr');
      const heading = doc.createElement('th');
      heading.scope = 'row';
      const label = doc.createElement('code');
      label.textContent = field.draft;
      const alias = doc.createElement('small');
      alias.textContent = field.implementation;
      heading.append(label, alias);
      row.append(heading);
      const typeCell = row.insertCell();
      typeCell.dataset.label = 'Type';
      const type = doc.createElement('code');
      type.textContent = field.type;
      typeCell.append(type);
      if (hasWireFields) {
        const wire = row.insertCell();
        wire.dataset.label = 'FlatBuffers';
        const location = doc.createElement('code');
        location.textContent = field.wire;
        wire.append(location);
      }
      row.insertCell().textContent = field.meaning;
      return row;
    }));
    find('.ms-notation').textContent = framed ? 'Byte ranges start at zero inside payload and exclude the end offset.'
      : loginStart ? 'LoginStart is the project’s transport table for salt delivery. All three fields are required.'
      : registration ? 'The registration codec encodes the two identifiers separately from the registration material.'
      : 'The application defines this lookup and sends the draft client identifier U as raw bytes.';
    contextSource.hidden = framed || registration;
    const source = find('.ms-source');
    source.hidden = !step.reference;
    if (step.reference) {
      source.href = draft + '#' + step.reference;
      source.textContent = 'Draft-04 · ' + (step.reference.startsWith('appendix-') ? 'Appendix ' + step.reference.slice(9) : '§' + step.reference.slice(8));
    }
  };
}
