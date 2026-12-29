# With Chrome, for the hotel websites that only answer a browser. The base image starts it on a virtual screen.
FROM apify/actor-node-playwright-chrome:22
COPY --chown=myuser package*.json ./
RUN npm install --omit=dev --omit=optional && rm -rf ~/.npm
COPY --chown=myuser . ./
# 512 MB machine: the page texts are big, so old ones are cleared early. No npm around it, that alone takes about 60 MB.
CMD ["node", "--max-old-space-size=300", "--max-semi-space-size=16", "src/main.js"]
