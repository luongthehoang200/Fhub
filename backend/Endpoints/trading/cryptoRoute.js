import express from 'express';
import CryptoCurrency from '../../Database_Schema/trading/Crypto.js';
import moment from 'moment';
import validateRequest from '../../utils/validation/validateRequest.js';

import { isAdmin } from '../../middleware/auth.js';
import { logger } from "../../src/lib/logger.js";
const cryptoRoute = express.Router();

cryptoRoute.post("/queryRoute", validateRequest(CryptoCurrency.schema), async (req, res) => {
    logger.debug("From cryptoRoute.js: ", req.body["symbol"], req.body["startDate"], req.body["endDate"]);
    const symbol = req.body["symbol"];
    try {
        const cryptoData = await CryptoCurrency.find().where({
            symbol: symbol,
            date: {
                $gte: new Date(req.body["startDate"]),
                $lte: new Date(req.body["endDate"])
            }
        }).sort({ "date": -1 });
        if (cryptoData.length > 0) {
            logger.debug(`Stock data for ${symbol}:`, cryptoData);
            return res.status(200).json(cryptoData);
        } else {
            logger.debug(`No Crypto data found for ${symbol}`);
            return res.status(404).send(`No Crypto data found for ${symbol}`);
        }
    } catch (err) {
        return res.status(500).send('Internal server error: ');
    }
});

cryptoRoute.post("/updateCryptoDB", isAdmin, validateRequest(CryptoCurrency.schema), async (req, res) => {
    try {
        await getCryptoPrice(req.body);
        return res.status(200).send("Success saving all Crypto Prices");
    } catch (error) {
        return res.status(500).send('Internal server error: ');
    }
});

// Function to get the latest entry in database
cryptoRoute.get("/latestCrypto", async (req, res) => {
    try {
        const latestEntry = await CryptoCurrency.findOne().sort({ date: -1 }).exec();
        if (latestEntry) {
            logger.debug(latestEntry.date);
            return res.status(200).json(latestEntry.date);
        } else {
            return res.status(404).send('No latest entry found');
        }
    } catch (error) {
        return res.status(500).json(error);
    }
});

async function getCryptoPrice(listOfCryptos) {
    try {
        logger.debug('Crypto responses:', listOfCryptos);
        const firstOfFebruary = moment("2024-02-01", "YYYY-MM-DD").toDate();
        for (const response of listOfCryptos) {
            if (!response) continue;
            const metaData = response['Meta Data'];
            const latestDateInDB = await getLatestDate(metaData["2. Digital Currency Code"]);
            const listOfPrice = response['Time Series (Digital Currency Daily)'];
            if (!metaData || !listOfPrice) {
                logger.debug('Missing metadata or time series data:', response);
                continue;
            }
            logger.debug(`Latest Date for ${metaData["2. Digital Currency Code"]}: `, latestDateInDB);
            logger.debug("First of February: ", firstOfFebruary);
            for (const [date, data] of Object.entries(listOfPrice)) {
                const recordDate = moment(date, "YYYY-MM-DD").toDate();
                if ((!latestDateInDB || new Date(recordDate) > new Date(latestDateInDB)) && (new Date(recordDate) > new Date(firstOfFebruary))) {
                    logger.debug(`Saving data for ${metaData["2. Digital Currency Code"]} for date ${recordDate}`);
                    await saveNewCrypto(metaData, data, recordDate);
                }
            }
            logger.debug("Saving Crypto complete!");
        }
    } catch (error) {
        logger.debug('Error in getCryptoPrice:', error);
    }
}

async function getLatestDate(symbol) {
    const latestEntry = await CryptoCurrency.findOne({ symbol: symbol }).sort({ date: -1 }).exec();
    if (latestEntry) {
        return latestEntry.date;
    } else {
        return null;
    }
}

async function saveNewCrypto(metaData, data, recordDate) {
    const newCrypto = new CryptoCurrency({
        cryptoName: metaData['3. Digital Currency Name'],
        symbol: metaData["2. Digital Currency Code"],
        open: data['1. open'],
        low : data['3. low'],
        high: data['2. high'],
        close: data['4. close'],
        volume: data['5. volume'],
        date: recordDate,
    });
    try {
        const savedCrypto = await newCrypto.save();
        logger.debug("Crypto saved successfully", metaData["2. Digital Currency Code"], "for date", recordDate);
    } catch (error) {
        logger.debug("Error saving new Crypto", error);
    }
}

export default cryptoRoute;
