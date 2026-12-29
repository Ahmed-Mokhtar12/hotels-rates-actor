FROM apify/actor-node-playwright-chrome:20
COPY --chown=myuser package*.json ./
RUN npm install --omit=dev --omit=optional && rm -rf ~/.npm
COPY --chown=myuser . ./
CMD xvfb-run -a -s "-screen 0 1366x900x24" npm start --silent
