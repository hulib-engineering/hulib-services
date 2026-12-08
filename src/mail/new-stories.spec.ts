import { readFileSync } from 'fs';
import * as path from 'path';
import Handlebars from 'handlebars';
import { MailService } from './mail.service';

const i18n = {
  t: (key: string, opts: { lang: string; args?: Record<string, unknown> }) => {
    const [file, ...parts] = key.split('.');
    const json = JSON.parse(
      readFileSync(
        path.join(process.cwd(), 'src/i18n', opts.lang, `${file}.json`),
        'utf8',
      ),
    );
    const value: string = parts.reduce((v, part) => v[part], json);
    return value.replace(/\{(\w+)\}/g, (_, k) => String(opts.args?.[k]));
  },
};

describe('New stories email', () => {
  it.each([
    [
      'vi',
      'HuLib vừa có 5 câu chuyện mới dành cho bạn 💙',
      'Khám phá các câu chuyện mới',
    ],
    ['en', '5 new stories on HuLib for you 💙', 'Explore New Stories'],
  ])(
    'should list every new story with its link in %s',
    async (locale, subject, buttonLabel) => {
      const mailer = { sendMail: jest.fn().mockResolvedValue(undefined) };
      const config = {
        getOrThrow: jest.fn((key: string) =>
          key === 'app.frontendDomain' ? 'https://example.com' : process.cwd(),
        ),
      };
      const service = new MailService(
        mailer as never,
        config as never,
        i18n as never,
      );

      await service.newStories({
        to: 'reader@example.com',
        fullName: 'Lan',
        locale,
        unsubscribeUrl: 'https://api.example.com/unsubscribe?token=abc',
        stories: [
          { id: 1, title: '<b>One</b>' },
          { id: 2, title: 'Two' },
          { id: 3, title: 'Three' },
          { id: 4, title: 'Four' },
          { id: 5, title: 'Five' },
        ],
      });

      const message = mailer.sendMail.mock.calls[0][0];
      expect(message).toMatchObject({
        to: 'reader@example.com',
        subject,
        throwOnError: true,
        list: { unsubscribe: 'https://api.example.com/unsubscribe?token=abc' },
        headers: { 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      });

      const html = Handlebars.compile(
        readFileSync(message.templatePath, 'utf8'),
        { strict: true },
      )(message.context);
      expect(html).toContain(buttonLabel);
      expect(html).toContain('href="https://example.com/explore-story"');
      for (const id of [1, 2, 3, 4, 5]) {
        expect(html).toContain(`https://example.com/explore-story/${id}`);
      }
      expect(html).toContain('Five');
      expect(html).toContain('&lt;b&gt;One&lt;/b&gt;');
      expect(html).not.toContain('<b>One</b>');
      // Handlebars HTML-escapes '='; browsers decode it back in href.
      expect(html).toContain(
        'https://api.example.com/unsubscribe?token&#x3D;abc',
      );
    },
  );
});
