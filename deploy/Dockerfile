# Optional: ShareTable never needs a container. Written on a computer without Docker, so not tried yet. See docs/guides/on-a-server.md.
FROM node:26-slim AS build
WORKDIR /source
RUN npm install --global pnpm@11.9.0
COPY . .
RUN pnpm install --frozen-lockfile --ignore-scripts && node tools/build/program.ts --out /program

FROM node:26-slim
COPY --from=build /program /program
RUN mkdir /data && chown node:node /data
USER node
ENV SHARETABLE_DATA=/data
VOLUME /data
# 4300 answers only inside the container. The door for the proxy is set with `open-for-proxy`.
EXPOSE 4343
STOPSIGNAL SIGTERM
ENTRYPOINT ["node", "/program/server.js"]
CMD ["start"]
