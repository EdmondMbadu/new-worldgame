import { Pipe, PipeTransform } from '@angular/core';
import { marked, Renderer, Tokens } from 'marked';

function asText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Only generated image messages may embed media. Treat model-provided HTML as text.
class ReplyRenderer extends Renderer {
  override html({ text }: Tokens.HTML | Tokens.Tag): string {
    return /^<br\s*\/?>$/i.test(text) ? '<br>' : asText(text);
  }

  override image({ text }: Tokens.Image): string {
    return asText(text);
  }

  override link(token: Tokens.Link): string {
    if (!/^https?:\/\//i.test(token.href)) return this.parser.parseInline(token.tokens);
    return super.link({ ...token, title: null })
      .replace('<a ', '<a target="_blank" rel="noopener noreferrer" ');
  }

  override table(token: Tokens.Table): string {
    return '<div class="reply-table">' + super.table(token) + '</div>';
  }

  override heading({ tokens, depth }: Tokens.Heading): string {
    const level = depth <= 2 ? 3 : 4;
    return '<h' + level + '>' + this.parser.parseInline(tokens) + '</h' + level + '>';
  }
}

export function renderReply(text: string): string {
  const tokens = marked.lexer(text, { gfm: true });
  return marked.parser(tokens, { renderer: new ReplyRenderer() });
}

// A pure pipe keeps old answers out of the Markdown parser when the draft changes.
@Pipe({ name: 'playgroundReply', standalone: true })
export class PlaygroundReplyPipe implements PipeTransform {
  transform(text: string): string {
    return renderReply(text);
  }
}
