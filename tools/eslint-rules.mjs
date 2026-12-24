// Lint rules of this project: the declaration order of the Go SDK, and no addresses in the source.

const CONSTANT = 0;
const ERROR = 1;
const TYPE = 2;
const EXPORTED_FUNCTION = 3;
const PRIVATE_FUNCTION = 4;
const GROUP_NAMES = ['constants', 'errors', 'types', 'exported functions', 'private functions'];

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function classify(statement) {
  const exported = statement.type === 'ExportNamedDeclaration' && statement.declaration !== null;
  const node = exported ? statement.declaration : statement;
  switch (node.type) {
    case 'VariableDeclaration':
      return { group: CONSTANT };
    case 'ClassDeclaration':
      return { group: node.id?.name.endsWith('Error') ? ERROR : TYPE };
    case 'TSInterfaceDeclaration':
    case 'TSTypeAliasDeclaration':
      return { group: TYPE };
    case 'FunctionDeclaration':
      return { group: exported ? EXPORTED_FUNCTION : PRIVATE_FUNCTION, name: node.id?.name };
    default:
      return undefined;
  }
}

export const goOrder = {
  meta: {
    type: 'layout',
    schema: [],
    messages: {
      group: '{{ found }} come before {{ previous }}, as in the Go SDK',
      name: 'functions are sorted A to Z: {{ name }} comes before {{ previous }}',
    },
  },
  create(context) {
    return {
      Program(program) {
        let last;
        for (const statement of program.body) {
          const current = classify(statement);
          if (!current) continue;
          if (last && current.group < last.group) {
            const data = { found: GROUP_NAMES[current.group], previous: GROUP_NAMES[last.group] };
            context.report({ node: statement, messageId: 'group', data });
          } else if (last && current.group === last.group && current.name && last.name) {
            // Overloads repeat the name, so equal names are in order.
            if (current.name.toLowerCase() < last.name.toLowerCase()) {
              context.report({ node: statement, messageId: 'name', data: { name: current.name, previous: last.name } });
            }
          }
          last = current;
        }
      },
    };
  },
};

export const noAddress = {
  meta: {
    type: 'problem',
    schema: [],
    messages: { address: 'an address does not belong in the source; take it from the network object or a parameter' },
  },
  create(context) {
    const check = (node, value) => {
      if (typeof value === 'string' && ADDRESS.test(value) && /\d/.test(value) && /[A-Z]/.test(value)) {
        context.report({ node, messageId: 'address' });
      }
    };
    return {
      Literal: (node) => check(node, node.value),
      TemplateElement: (node) => check(node, node.value.cooked),
    };
  },
};

export default { rules: { 'go-order': goOrder, 'no-address': noAddress } };
