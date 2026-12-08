import { readFileSync } from 'fs';
import * as path from 'path';
import Handlebars from 'handlebars';
import { MailService } from './mail.service';

const i18n = {
  t: (key: string, opts: { lang: string }) => {
    const [file, ...parts] = key.split('.');
    const json = JSON.parse(
      readFileSync(
        path.join(process.cwd(), 'src/i18n', opts.lang, `${file}.json`),
        'utf8',
      ),
    );
    return parts.reduce((value, part) => value[part], json);
  },
};

describe('Weekly story digest email', () => {
  it.each([
    ['vi', 'Lượt chia sẻ', 'Xem câu chuyện của bạn'],
    ['en', 'Shares', 'View Your Story'],
  ])(
    'should render every active story with its counts in %s',
    async (locale, sharesLabel, buttonLabel) => {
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

      await service.weeklyStoryDigest({
        to: 'huber@example.com',
        fullName: 'Thao',
        locale,
        unsubscribeUrl: 'https://api.example.com/unsubscribe?token=abc',
        stories: [
          {
            id: 7,
            title: '<b>Story</b>',
            likes: 5,
            comments: 2,
            shares: 1,
          },
        ],
      });

      const message = mailer.sendMail.mock.calls[0][0];
      expect(message).toMatchObject({
        to: 'huber@example.com',
        throwOnError: true,
        list: { unsubscribe: 'https://api.example.com/unsubscribe?token=abc' },
        headers: { 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      });

      const html = Handlebars.compile(
        readFileSync(message.templatePath, 'utf8'),
      )(message.context);
      expect(html).toContain(sharesLabel);
      expect(html).not.toMatch(/heart|thả tim/i);
      expect(html).toContain(buttonLabel);
      expect(html).toContain('https://example.com/explore-story/7');
      // Handlebars HTML-escapes '='; browsers decode it back in href.
      expect(html).toContain(
        'https://api.example.com/unsubscribe?token&#x3D;abc',
      );
      expect(html).toContain('&lt;b&gt;Story&lt;/b&gt;');
      expect(html).not.toContain('<b>Story</b>');
    },
  );
});
